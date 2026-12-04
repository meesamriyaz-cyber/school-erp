import mongoose from "mongoose";
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import Tenant from "../models/Tenant.js";
import User from "../models/User.js";
import Guardian from "../models/Guardian.js";
import StudentGuardian from "../models/StudentGuardian.js";
import Conversation from "../models/Conversation.js";
import ConversationMember from "../models/ConversationMember.js";
import Message from "../models/Message.js";
import MessageReceipt from "../models/MessageReceipt.js";
import Notification from "../models/Notification.js";
import MessageEventOutbox from "../models/MessageEventOutbox.js";
import { processPendingMessageEvents, messagingEventOutboxPolicy } from "../services/messagingEventOutboxService.js";

import dotenv from "dotenv";
dotenv.config({ path: new URL("../../.env", import.meta.url), override: false });

const TEST_DATABASE = "school-erp-test";
const testMongoUri = process.env.MONGO_TEST_URI?.trim() || "";
const integrationDescribe = testMongoUri ? describe : describe.skip;

let tenant;
let parent;
let teacher;
let guardian;
let studentId;
let conversation;
let message;
let outboxEvent;

integrationDescribe("messaging event outbox MongoDB integration", () => {
  beforeAll(async () => {
    const match = testMongoUri.match(/^mongodb(?:\+srv)?:\/\/[^/]+\/([^?]+)/);
    if (!match || decodeURIComponent(match[1]) !== TEST_DATABASE) {
      throw new Error(`Safety stop: expected ${TEST_DATABASE}`);
    }

    await mongoose.connect(testMongoUri, { serverSelectionTimeoutMS: 10000 });
    if (mongoose.connection.name !== TEST_DATABASE) {
      throw new Error("Safety stop: connected to an unexpected database");
    }

    // MongoDB transactions require a replica set or sharded cluster. Verify
    // the server's hello response rather than relying on driver topology labels.
    const hello = await mongoose.connection.db.admin().command({ hello: 1 });
    if (!hello.setName && !hello.msg?.includes("isdbgrid")) {
      throw new Error("Safety stop: MongoDB integration tests require a replica set or sharded cluster");
    }

    const suffix = randomUUID().replaceAll("-", "").slice(0, 16);
    tenant = await Tenant.create({ name: `Outbox Integration ${suffix}`, slug: `outbox-int-${suffix}`, status: "active" });
    parent = await User.create({
      tenantId: tenant._id, firstName: "Outbox", lastName: "Parent",
      email: `outbox-parent-${suffix}@example.test`, passwordHash: "integration-test-only-hash",
      role: "parent", status: "active",
    });
    teacher = await User.create({
      tenantId: tenant._id, firstName: "Outbox", lastName: "Teacher",
      email: `outbox-teacher-${suffix}@example.test`, passwordHash: "integration-test-only-hash",
      role: "teacher", status: "active",
    });
    guardian = await Guardian.create({
      tenantId: tenant._id, userId: parent._id,
      firstName: "Outbox", lastName: "Guardian", status: "active",
    });
    studentId = new mongoose.Types.ObjectId();
    await StudentGuardian.create({
      tenantId: tenant._id, studentId, guardianId: guardian._id,
      relationship: "mother", isPrimary: true, canAccessPortal: true,
      receivesCommunication: true, status: "active",
    });
    conversation = await Conversation.create({
      tenantId: tenant._id, type: "parent_teacher", studentId,
      enrollmentId: new mongoose.Types.ObjectId(), guardianId: guardian._id,
      parentUserId: parent._id, teacherUserId: teacher._id,
      teacherAssignmentId: new mongoose.Types.ObjectId(), createdBy: teacher._id, status: "open",
    });
    await ConversationMember.create({
      tenantId: tenant._id, conversationId: conversation._id,
      userId: parent._id, roleAtJoin: "parent", memberType: "member", status: "active",
    });
    message = await Message.create({
      tenantId: tenant._id, conversationId: conversation._id, senderUserId: teacher._id,
      senderRole: "teacher", body: "Integration test message", messageType: "text", status: "active",
    });
    await MessageReceipt.create({
      tenantId: tenant._id, conversationId: conversation._id,
      messageId: message._id, userId: parent._id,
    });
    outboxEvent = await MessageEventOutbox.create({
      tenantId: tenant._id, eventId: `message-created-${suffix}`,
      eventType: "message.created", conversationId: conversation._id,
      messageId: message._id, payload: { recipientUserIds: [String(parent._id)] },
      status: "pending", attempts: 0, nextAttemptAt: new Date(Date.now() - 1000),
    });
  }, 30000);

  afterAll(async () => {
    if (mongoose.connection.readyState === 1 && tenant?._id) {
      await Notification.deleteMany({ tenantId: tenant._id });
      await MessageEventOutbox.deleteMany({ tenantId: tenant._id });
      await MessageReceipt.deleteMany({ tenantId: tenant._id });
      await Message.deleteMany({ tenantId: tenant._id });
      await ConversationMember.deleteMany({ tenantId: tenant._id });
      await Conversation.deleteMany({ tenantId: tenant._id });
      await StudentGuardian.deleteMany({ tenantId: tenant._id });
      await Guardian.deleteMany({ tenantId: tenant._id });
      await User.deleteMany({ tenantId: tenant._id });
      await Tenant.deleteOne({ _id: tenant._id });
    }
    if (mongoose.connection.readyState !== 0) await mongoose.disconnect();
  }, 30000);

  it("rolls back message and receipt writes when the outbox insert aborts the transaction", async () => {
    const rollbackKey = `rollback-${randomUUID()}`;
    await MessageEventOutbox.create({
      tenantId: tenant._id, eventId: rollbackKey, eventType: "message.created",
      conversationId: conversation._id, messageId: message._id, payload: {},
      status: "delivered", attempts: 1,
    });
    const candidate = new mongoose.Types.ObjectId();
    const session = await mongoose.startSession();
    try {
      await expect(session.withTransaction(async () => {
        await Message.create([{
          _id: candidate, tenantId: tenant._id, conversationId: conversation._id,
          senderUserId: teacher._id, senderRole: "teacher",
          body: "This write must roll back", messageType: "text", status: "active",
        }], { session });
        await MessageReceipt.create([{
          tenantId: tenant._id, conversationId: conversation._id,
          messageId: candidate, userId: parent._id,
        }], { session });
        await MessageEventOutbox.create([{
          tenantId: tenant._id, eventId: rollbackKey, eventType: "message.created",
          conversationId: conversation._id, messageId: candidate, payload: {},
        }], { session });
      })).rejects.toBeTruthy();
    } finally {
      await session.endSession();
    }
    expect(await Message.countDocuments({ tenantId: tenant._id, _id: candidate })).toBe(0);
    expect(await MessageReceipt.countDocuments({ tenantId: tenant._id, messageId: candidate })).toBe(0);
    expect(await MessageEventOutbox.countDocuments({ tenantId: tenant._id, eventId: rollbackKey })).toBe(1);
  }, 30000);
  it("atomically grants a single claim when two independent claim operations race", async () => {
    const now = new Date();
    const filter = {
      _id: outboxEvent._id,
      eventType: "message.created",
      status: "pending",
      attempts: { $lt: messagingEventOutboxPolicy.maxAttempts },
      nextAttemptAt: { $lte: now },
    };
    const claim = (token) => MessageEventOutbox.findOneAndUpdate(
      filter,
      { $set: { status: "processing", processingStartedAt: now, processingToken: token }, $inc: { attempts: 1 } },
      { returnDocument: "after" },
    ).select("+processingToken").lean();
    const [first, second] = await Promise.all([claim("worker-one"), claim("worker-two")]);
    expect([first, second].filter(Boolean)).toHaveLength(1);
    const persisted = await MessageEventOutbox.findById(outboxEvent._id).select("+processingToken").lean();
    expect(persisted.status).toBe("processing");
    expect(["worker-one", "worker-two"]).toContain(persisted.processingToken);
    expect(persisted.attempts).toBe(1);
  }, 30000);

  it("reclaims an expired lease, fences the old token, and commits notification, receipt and acknowledgement", async () => {
    await MessageEventOutbox.updateOne(
      { _id: outboxEvent._id, tenantId: tenant._id },
      { $set: {
        status: "processing", attempts: 1,
        processingStartedAt: new Date(Date.now() - messagingEventOutboxPolicy.processingLeaseMs - 1000),
        processingToken: "expired-worker-token",
      } },
    );

    const result = await processPendingMessageEvents({ batchSize: 1 });
    expect(result).toMatchObject({ processed: 1, skipped: false });

    const persisted = await MessageEventOutbox.findById(outboxEvent._id).lean();
    expect(persisted.status).toBe("delivered");
    expect(persisted.processingToken).toBeUndefined();

    // A worker holding the expired token cannot acknowledge the reclaimed event.
    const staleAcknowledgement = await MessageEventOutbox.updateOne(
      { _id: outboxEvent._id, tenantId: tenant._id, status: "processing", processingToken: "expired-worker-token" },
      { $set: { status: "delivered" } },
    );
    expect(staleAcknowledgement.matchedCount).toBe(0);

    const notifications = await Notification.find({
      tenantId: tenant._id, recipientUserId: parent._id, eventKey: `message:${message._id}:received:${parent._id}`,
    }).lean();
    expect(notifications).toHaveLength(1);
    expect(notifications[0].deliveryStatus).toBe("pending");

    const receipt = await MessageReceipt.findOne({
      tenantId: tenant._id, messageId: message._id, userId: parent._id,
    }).lean();
    expect(receipt.deliveredAt).toBeInstanceOf(Date);
  }, 30000);

  it("dead-letters an expired final-attempt lease in MongoDB", async () => {
    const exhausted = await MessageEventOutbox.create({
      tenantId: tenant._id,
      eventId: `exhausted-${randomUUID()}`,
      eventType: "message.created",
      conversationId: conversation._id,
      messageId: message._id,
      payload: {},
      status: "processing",
      attempts: messagingEventOutboxPolicy.maxAttempts,
      processingStartedAt: new Date(Date.now() - messagingEventOutboxPolicy.processingLeaseMs - 1000),
      processingToken: "final-expired-token",
      nextAttemptAt: new Date(Date.now() - 1000),
    });

    const result = await processPendingMessageEvents({ batchSize: 1 });
    expect(result).toMatchObject({ processed: 1, skipped: false });
    const persisted = await MessageEventOutbox.findById(exhausted._id).lean();
    expect(persisted.status).toBe("failed");
    expect(persisted.attempts).toBe(messagingEventOutboxPolicy.maxAttempts + 1);
    expect(persisted.lastError).toContain("final attempt");
  }, 30000);

  it("does not reprocess a delivered event or duplicate its notification", async () => {
    const result = await processPendingMessageEvents({ batchSize: 1 });
    expect(result).toMatchObject({ processed: 0, skipped: false });
    const count = await Notification.countDocuments({
      tenantId: tenant._id, recipientUserId: parent._id,
      eventKey: `message:${message._id}:received:${parent._id}`,
    });
    expect(count).toBe(1);
  }, 30000);
});
