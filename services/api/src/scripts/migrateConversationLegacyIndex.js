import mongoose from "mongoose";

import env from "../config/env.js";
import {
  LEGACY_CONVERSATION_INDEX_NAME,
  LEGACY_CONVERSATION_INDEX_KEYS,
  LEGACY_DUPLICATE_PIPELINE,
  UNIFIED_CONVERSATION_INDEX_NAME,
  UNIFIED_CONVERSATION_INDEX_OPTIONS,
  inspectConversationIndexState,
} from "../services/messagingConversationIndexMigration.js";

const SAMPLE_LIMIT = 20;
const APPLY = process.env.MESSAGING_INDEX_MIGRATION_APPLY === "1";

const stable = (value) => {
  if (Array.isArray(value)) return value.map(stable);
  if (value && typeof value === "object") {
    return Object.fromEntries(Object.keys(value).sort().map((key) => [key, stable(value[key])]));
  }
  return value;
};

async function run() {
  await mongoose.connect(env.mongoUri, { serverSelectionTimeoutMS: 10000 });
  try {
    const database = mongoose.connection.db;
    const databaseName = mongoose.connection.name;
    const collectionExists = await database.listCollections(
      { name: "conversations" },
      { nameOnly: true },
    ).hasNext();

    if (!collectionExists) {
      throw new Error("Safety stop: conversations collection does not exist; verify the selected database before migration.");
    }

    const collection = database.collection("conversations");
    const indexes = await collection.listIndexes().toArray();
    const state = inspectConversationIndexState(indexes);
    const duplicateGroups = await collection.aggregate([
      ...LEGACY_DUPLICATE_PIPELINE,
      {
        $facet: {
          summary: [{ $count: "duplicateKeyGroups" }],
          samples: [{ $limit: SAMPLE_LIMIT }],
        },
      },
    ]).toArray();
    const duplicateSummary = duplicateGroups[0] || { summary: [], samples: [] };
    const duplicateKeyGroups = duplicateSummary.summary[0]?.duplicateKeyGroups || 0;
    const untypedLegacyCount = await collection.countDocuments({ type: { $exists: false } });

    const report = {
      migration: "conversation_legacy_unique_index",
      environment: env.nodeEnv,
      database: databaseName,
      mode: APPLY ? "apply" : "dry_run",
      readOnly: !APPLY,
      duplicateLegacyKeyGroups: duplicateKeyGroups,
      untypedLegacyConversationCount: untypedLegacyCount,
      duplicateSamples: duplicateSummary.samples,
      indexState: state,
      expected: {
        legacyIndexName: LEGACY_CONVERSATION_INDEX_NAME,
        replacementIndexName: UNIFIED_CONVERSATION_INDEX_NAME,
        key: LEGACY_CONVERSATION_INDEX_KEYS,
        partialFilterExpression: UNIFIED_CONVERSATION_INDEX_OPTIONS.partialFilterExpression,
      },
      actions: [],
    };

    if (!state.safe) {
      console.log(JSON.stringify(report, null, 2));
      throw new Error(`Safety stop: ${state.reason}`);
    }
    if (duplicateKeyGroups > 0) {
      console.log(JSON.stringify(report, null, 2));
      throw new Error("Safety stop: duplicate legacy conversation keys must be reviewed and resolved before index migration.");
    }
    if (state.alreadyMigrated) {
      if (untypedLegacyCount > 0) {
        console.log(JSON.stringify(report, null, 2));
        throw new Error("Safety stop: replacement index exists but legacy documents still lack type; manual review is required.");
      }
      report.actions.push("Replacement index is present and verified; legacy index is absent. No action required.");
      console.log(JSON.stringify(report, null, 2));
      return;
    }

    if (state.createReplacement) {
      report.actions.push("Backfill missing legacy type values to parent_teacher, then create and verify the partial unique replacement index.");
    }
    if (state.dropLegacy) {
      report.actions.push("Only after replacement verification, drop the old unfiltered unique index.");
    }

    if (!APPLY) {
      report.actions.push("Dry run only. No database index was changed.");
      console.log(JSON.stringify(report, null, 2));
      return;
    }

    if (process.env.MESSAGING_INDEX_MIGRATION_CONFIRM_DATABASE !== databaseName) {
      throw new Error("Safety stop: set MESSAGING_INDEX_MIGRATION_CONFIRM_DATABASE to the exact selected database name.");
    }
    if (env.nodeEnv === "production" && process.env.MESSAGING_INDEX_MIGRATION_CONFIRM_PRODUCTION !== "1") {
      throw new Error("Safety stop: production requires MESSAGING_INDEX_MIGRATION_CONFIRM_PRODUCTION=1 after backup and maintenance approval.");
    }

    if (state.createReplacement) {
      // Existing documents predate the type field. This schema backfill is safe
      // only after duplicate detection has checked both typed and untyped records.
      const backfill = await collection.updateMany(
        { type: { $exists: false } },
        { $set: { type: "parent_teacher" } },
      );
      report.backfilledLegacyTypeCount = backfill.modifiedCount;

      const remainingUntyped = await collection.countDocuments({ type: { $exists: false } });
      if (remainingUntyped !== 0) {
        throw new Error("Safety stop: legacy type backfill did not complete; the old index was not dropped.");
      }

      await collection.createIndex(LEGACY_CONVERSATION_INDEX_KEYS, UNIFIED_CONVERSATION_INDEX_OPTIONS);
    }

    const verifiedIndexes = await collection.listIndexes().toArray();
    const verifiedReplacement = verifiedIndexes.some((index) =>
      index.name === UNIFIED_CONVERSATION_INDEX_NAME
      && index.unique === true
      && JSON.stringify(stable(index.key)) === JSON.stringify(stable(LEGACY_CONVERSATION_INDEX_KEYS))
      && JSON.stringify(stable(index.partialFilterExpression))
        === JSON.stringify(stable(UNIFIED_CONVERSATION_INDEX_OPTIONS.partialFilterExpression))
    );

    if (!verifiedReplacement) {
      throw new Error("Safety stop: replacement index could not be verified. The old index was not dropped.");
    }

    if (state.dropLegacy) {
      await collection.dropIndex(LEGACY_CONVERSATION_INDEX_NAME);
    }

    const finalIndexes = await collection.listIndexes().toArray();
    const finalState = inspectConversationIndexState(finalIndexes);
    if (!finalState.safe || !finalState.alreadyMigrated) {
      throw new Error("Index migration did not reach the expected final state. Inspect database indexes before retrying.");
    }

    report.actions.push("Replacement index verified; old index dropped; final index state verified.");
    report.readOnly = false;
    report.mode = "applied";
    console.log(JSON.stringify(report, null, 2));
  } finally {
    await mongoose.disconnect();
  }
}

run().catch((error) => {
  console.error("Conversation index migration stopped:", error);
  process.exitCode = 1;
});
