import dotenv from "dotenv";
dotenv.config({ path: new URL("../../.env", import.meta.url), override: false });

import mongoose from "mongoose";
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import Tenant from "../models/Tenant.js";
import User from "../models/User.js";
import Conversation from "../models/Conversation.js";
import ConversationMember from "../models/ConversationMember.js";
import ConversationExport from "../models/ConversationExport.js";
import MessagingAuditLog from "../models/MessagingAuditLog.js";
import { requestConversationExport } from "../services/messagingExportService.js";

const TEST_DATABASE = "school-erp-test";
const testMongoUri = process.env.MONGO_TEST_URI?.trim() || "";
const integrationDescribe = testMongoUri ? describe : describe.skip;
let tenant, otherTenant, teacher, outsider, conversation;

integrationDescribe("secure conversation export authorization integration", () => {
  beforeAll(async () => {
    const match = testMongoUri.match(/^mongodb(?:\+srv)?:\/\/[^/]+\/([^?]+)/);
    if (!match || decodeURIComponent(match[1]) !== TEST_DATABASE) {
      throw new Error(`Safety stop: expected ${TEST_DATABASE}`);
    }
    await mongoose.connect(testMongoUri, { serverSelectionTimeoutMS: 10000 });
    if (mongoose.connection.name !== TEST_DATABASE) throw new Error("Safety stop: unexpected database");
    const suffix = randomUUID().replaceAll("-", "").slice(0, 12);
    [tenant, otherTenant] = await Promise.all([
      Tenant.create({ name: `Export ${suffix}`, slug: `export-${suffix}`, status: "active" }),
      Tenant.create({ name: `Export Other ${suffix}`, slug: `export-other-${suffix}`, status: "active" }),
    ]);
    [teacher, outsider] = await Promise.all([
      User.create({ tenantId: tenant._id, firstName: "Export", lastName: "Teacher", email: `export-teacher-${suffix}@example.test`, passwordHash: "test-only", role: "teacher", status: "active" }),
      User.create({ tenantId: otherTenant._id, firstName: "Other", lastName: "Teacher", email: `export-outsider-${suffix}@example.test`, passwordHash: "test-only", role: "teacher", status: "active" }),
    ]);
    conversation = await Conversation.create({
      tenantId: tenant._id, type: "staff_direct", contextType: "none",
      title: "Export authorization test", createdBy: teacher._id, status: "open",
    });
    await ConversationMember.create({
      tenantId: tenant._id, conversationId: conversation._id, userId: teacher._id,
      roleAtJoin: "teacher", memberType: "owner", status: "active",
    });
  }, 30000);

  afterAll(async () => {
    if (mongoose.connection.readyState === 1) {
      if (tenant?._id) {
        await MessagingAuditLog.deleteMany({ tenantId: tenant._id });
        await ConversationExport.deleteMany({ tenantId: tenant._id });
        await ConversationMember.deleteMany({ tenantId: tenant._id });
        await Conversation.deleteMany({ tenantId: tenant._id });
        await User.deleteMany({ tenantId: { $in: [tenant._id, otherTenant?._id] } });
        await Tenant.deleteMany({ _id: { $in: [tenant._id, otherTenant?._id] } });
      }
      await mongoose.disconnect();
    }
  }, 30000);

  it("creates an audited job for an active member and denies a cross-tenant outsider", async () => {
    const job = await requestConversationExport({
      tenantId: tenant._id, userId: teacher._id, role: "teacher",
      conversationId: conversation._id,
      rangeStart: "2026-12-01T00:00:00.000Z", rangeEnd: "2026-12-05T00:00:00.000Z",
    });
    expect(job.status).toBe("pending");
    expect(String(job.tenantId)).toBe(String(tenant._id));
    expect(await MessagingAuditLog.exists({
      tenantId: tenant._id, conversationId: conversation._id,
      actorUserId: teacher._id, action: "export.requested",
    })).toBeTruthy();

    await expect(requestConversationExport({
      tenantId: otherTenant._id, userId: outsider._id, role: "teacher",
      conversationId: conversation._id,
      rangeStart: "2026-12-01T00:00:00.000Z", rangeEnd: "2026-12-05T00:00:00.000Z",
    })).rejects.toMatchObject({ code: "EXPORT_NOT_FOUND" });
  }, 30000);

  it("denies export after the conversation membership is revoked", async () => {
    await ConversationMember.updateOne({
      tenantId: tenant._id, conversationId: conversation._id, userId: teacher._id,
    }, { $set: { status: "removed" } });
    await expect(requestConversationExport({
      tenantId: tenant._id, userId: teacher._id, role: "teacher",
      conversationId: conversation._id,
      rangeStart: "2026-12-01T00:00:00.000Z", rangeEnd: "2026-12-05T00:00:00.000Z",
    })).rejects.toMatchObject({ code: "EXPORT_NOT_FOUND" });
  }, 30000);
});
