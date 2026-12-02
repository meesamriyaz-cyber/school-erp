import { describe, expect, it } from "vitest";

import {
  LEGACY_CONVERSATION_INDEX_NAME,
  LEGACY_CONVERSATION_INDEX_KEYS,
  LEGACY_DUPLICATE_PIPELINE,
  UNIFIED_CONVERSATION_INDEX_NAME,
  UNIFIED_CONVERSATION_INDEX_OPTIONS,
  hasExpectedLegacyIndex,
  hasExpectedUnifiedIndex,
  inspectConversationIndexState,
} from "../services/messagingConversationIndexMigration.js";

const legacyIndex = {
  name: LEGACY_CONVERSATION_INDEX_NAME,
  key: LEGACY_CONVERSATION_INDEX_KEYS,
  unique: true,
};
const unifiedIndex = {
  name: UNIFIED_CONVERSATION_INDEX_NAME,
  key: LEGACY_CONVERSATION_INDEX_KEYS,
  unique: true,
  partialFilterExpression: UNIFIED_CONVERSATION_INDEX_OPTIONS.partialFilterExpression,
};

describe("legacy conversation index migration contract", () => {
  it("recognizes the exact legacy unique index", () => {
    expect(hasExpectedLegacyIndex([legacyIndex])).toBe(true);
    expect(hasExpectedLegacyIndex([{ ...legacyIndex, unique: false }])).toBe(false);
    expect(hasExpectedLegacyIndex([{ ...legacyIndex, key: { tenantId: 1 } }])).toBe(false);
  });

  it("recognizes only the exact partial replacement index", () => {
    expect(hasExpectedUnifiedIndex([unifiedIndex])).toBe(true);
    expect(hasExpectedUnifiedIndex([{ ...unifiedIndex, partialFilterExpression: { type: "parent_teacher" } }])).toBe(false);
    expect(hasExpectedUnifiedIndex([{ ...unifiedIndex, unique: false }])).toBe(false);
  });

  it("plans create-verify-drop when only the legacy index exists", () => {
    expect(inspectConversationIndexState([legacyIndex])).toEqual({
      safe: true,
      alreadyMigrated: false,
      createReplacement: true,
      dropLegacy: true,
    });
  });

  it("recognizes an already migrated database without proposing writes", () => {
    expect(inspectConversationIndexState([unifiedIndex])).toEqual({
      safe: true,
      alreadyMigrated: true,
      createReplacement: false,
      dropLegacy: false,
    });
  });

  it("stops when neither expected index exists or a named index has drifted", () => {
    expect(inspectConversationIndexState([{ name: "_id_", key: { _id: 1 }, unique: true }]).safe).toBe(false);
    expect(inspectConversationIndexState([{ ...legacyIndex, unique: false }]).safe).toBe(false);
    expect(inspectConversationIndexState([{ ...unifiedIndex, partialFilterExpression: { type: "group" } }]).safe).toBe(false);
  });

  it("stops for unexpected unique indexes on the legacy key", () => {
    expect(inspectConversationIndexState([
      legacyIndex,
      { name: "unexpected_unique_key", key: LEGACY_CONVERSATION_INDEX_KEYS, unique: true },
    ])).toMatchObject({ safe: false });
  });

  it("checks both current and pre-unification documents for duplicate legacy keys", () => {
    expect(LEGACY_DUPLICATE_PIPELINE[0].$match.$or).toEqual([
      { type: "parent_teacher" },
      { type: { $exists: false } },
    ]);
    expect(LEGACY_DUPLICATE_PIPELINE.at(-1)).toEqual({ $match: { count: { $gt: 1 } } });
  });

  it("keeps the replacement index partial to legacy conversation types", () => {
    expect(UNIFIED_CONVERSATION_INDEX_OPTIONS.partialFilterExpression).toEqual({
      $or: [
        { type: "parent_teacher" },
        { type: { $exists: false } },
      ],
    });
  });
});
