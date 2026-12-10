import mongoose from "mongoose";
import env from "../config/env.js";

const APPLY = process.env.ATTENDANCE_REVISION_MIGRATION_APPLY === "1";

const run = async () => {
  await mongoose.connect(env.mongoUri, { serverSelectionTimeoutMS: 10000 });
  try {
    const databaseName = mongoose.connection.name;
    const collection = mongoose.connection.db.collection("attendances");
    const missingRevision = await collection.countDocuments({ revision: { $exists: false } });
    const invalidRevision = await collection.countDocuments({ revision: { $exists: true, $not: { $type: "number" } } });
    const report = {
      migration: "attendance_revision_v1",
      environment: env.nodeEnv,
      database: databaseName,
      mode: APPLY ? "apply" : "dry_run",
      readOnly: !APPLY,
      recordsMissingRevision: missingRevision,
      recordsWithInvalidRevisionType: invalidRevision,
    };
    if (invalidRevision > 0) throw new Error("Safety stop: records contain non-numeric revisions and require manual review.");
    if (!APPLY) {
      console.log(JSON.stringify(report, null, 2));
      return;
    }
    if (process.env.ATTENDANCE_REVISION_MIGRATION_CONFIRM_DATABASE !== databaseName) {
      throw new Error("Safety stop: set ATTENDANCE_REVISION_MIGRATION_CONFIRM_DATABASE to the exact selected database name.");
    }
    const result = await collection.updateMany(
      { revision: { $exists: false } },
      { $set: { revision: 1 } },
    );
    const remaining = await collection.countDocuments({ revision: { $exists: false } });
    if (remaining !== 0) throw new Error("Migration did not backfill every attendance record.");
    console.log(JSON.stringify({ ...report, mode: "applied", readOnly: false, backfilled: result.modifiedCount, remaining }, null, 2));
  } finally {
    await mongoose.disconnect();
  }
};

run().catch((error) => {
  console.error("Attendance revision migration stopped:", error);
  process.exitCode = 1;
});
