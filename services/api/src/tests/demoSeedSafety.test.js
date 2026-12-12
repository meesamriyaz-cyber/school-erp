import { describe, expect, it } from "vitest";
import { readFile } from "node:fs/promises";
import { assertSafeSeedTarget, parseSeedArgs } from "../scripts/demoSeedSafety.js";

describe("principal analytics demo dataset", () => {
  it("creates recent admissions, a full attendance window, and comparable published results", async () => {
    const source = await readFile(new URL("../scripts/seedDemoSchools.js", import.meta.url), "utf8");
    expect(source).toContain("i < 5 ? dateAt(-20 - i) : dateAt(-500 - i)");
    expect(source).toContain("i < 5 ? dateAt(-20 - i) : dateAt(-200)");
    expect(source).toContain("for (let d = 1; d <= 30; d += 1)");
    expect(source).toContain("for (const [examIndex, offset] of [-90, -10].entries())");
    expect(source).toContain("status: \"published\"");
    expect(source).toContain("await FeePayment.insertMany(payments)");
  });
});

describe("demo seed argument validation", () => {
  it("defaults to all profiles without writing in dry-run mode", () => {
    expect(parseSeedArgs(["--dry-run"])).toEqual({
      profile: "all", dryRun: true, clean: false,
    });
  });

  it("accepts each named profile", () => {
    expect(parseSeedArgs(["--profile=medium"]).profile).toBe("medium");
  });

  it("rejects unknown profiles and options", () => {
    expect(() => parseSeedArgs(["--profile=enterprise"])).toThrow("Profile must be small, medium, large, or all.");
    expect(() => parseSeedArgs(["--force"])).toThrow("Unknown argument: --force");
  });

  it("does not allow cleanup to be combined with a profile", () => {
    expect(() => parseSeedArgs(["--clean", "--profile=small"])).toThrow("--clean cannot be combined with --profile.");
  });
});

describe("demo seed database safety", () => {
  it("allows an Atlas database explicitly named as a test database", () => {
    expect(assertSafeSeedTarget({
      nodeEnv: "test",
      uri: "mongodb+srv://user:secret@cluster0.example.mongodb.net/school-erp-test?retryWrites=true",
    })).toMatchObject({ database: "school-erp-test", kind: "atlas-test" });
  });

  it("allows standard Atlas replica-set hosts with ports", () => {
    expect(assertSafeSeedTarget({
      nodeEnv: "test",
      uri: "mongodb://user:secret@cluster-shard-00-00.example.mongodb.net:27017,cluster-shard-00-01.example.mongodb.net:27017,cluster-shard-00-02.example.mongodb.net:27017/school-erp-test?replicaSet=atlas-example",
    })).toMatchObject({ database: "school-erp-test", kind: "atlas-test" });
  });

  it("rejects mixed Atlas and unrecognised hosts", () => {
    expect(() => assertSafeSeedTarget({
      nodeEnv: "test",
      uri: "mongodb://user:secret@cluster-shard-00-00.example.mongodb.net:27017,db.example.com:27017/school-erp-test",
    })).toThrow("unrecognised MongoDB host");
  });

  it("allows a local test database", () => {
    expect(assertSafeSeedTarget({
      nodeEnv: "test", uri: "mongodb://127.0.0.1:27017/school-erp-test",
    })).toMatchObject({ database: "school-erp-test", kind: "local-test" });
  });

  it("blocks development and production environments", () => {
    for (const nodeEnv of ["development", "production"]) {
      expect(() => assertSafeSeedTarget({
        nodeEnv, uri: "mongodb+srv://cluster.example.mongodb.net/school-erp-test",
      })).toThrow("Demo seeding is permitted only when NODE_ENV=test.");
    }
  });

  it("blocks databases without test in the database name", () => {
    expect(() => assertSafeSeedTarget({
      nodeEnv: "test", uri: "mongodb+srv://cluster.example.mongodb.net/school-erp",
    })).toThrow("database name must explicitly contain 'test'");
  });

  it("blocks unrecognised remote MongoDB hosts", () => {
    expect(() => assertSafeSeedTarget({
      nodeEnv: "test", uri: "mongodb+srv://db.example.com/school-erp-test",
    })).toThrow("unrecognised MongoDB host");
  });
});
