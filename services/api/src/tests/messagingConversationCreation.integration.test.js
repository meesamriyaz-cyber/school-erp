import dotenv from "dotenv";
dotenv.config({ path: new URL("../../.env", import.meta.url), override: false });

import mongoose from "mongoose";
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import Tenant from "../models/Tenant.js";
import User from "../models/User.js";
import Staff from "../models/Staff.js";
import Conversation from "../models/Conversation.js";
import ConversationMember from "../models/ConversationMember.js";
import Message from "../models/Message.js";
import MessageReceipt from "../models/MessageReceipt.js";
import MessageEventOutbox from "../models/MessageEventOutbox.js";
import { sendConversationMessage } from "../services/messagingMessageService.js";
import {
  editConversationMessage, deleteConversationMessage, markConversationMessagesRead,
} from "../services/messagingMessageLifecycleService.js";
import { createDirectConversation } from "../services/messagingConversationCreationService.js";

const TEST_DATABASE = "school-erp-test";
const testMongoUri = process.env.MONGO_TEST_URI?.trim() || "";
const integrationDescribe = testMongoUri ? describe : describe.skip;
const tenantIds = [];
const userIds = [];
const staffIds = [];
const conversationIds = [];

let tenant;
let teacher;
let accountant;
let peerTeacher;

async function createParticipants() {
  const suffix = randomUUID().replaceAll("-", "").slice(0, 16);
  tenant = await Tenant.create({
    name: `Messaging Transaction Test ${suffix}`,
    slug: `messaging-transaction-${suffix}`,
    status: "active",
  });
  tenantIds.push(tenant._id);

  const users = await User.create([
    {
      tenantId: tenant._id, firstName: "Messaging", lastName: "Teacher",
      email: `messaging-teacher-${suffix}@example.test`,
      passwordHash: "integration-test-only-hash", role: "teacher", status: "active",
    },
    {
      tenantId: tenant._id, firstName: "Messaging", lastName: "Accountant",
      email: `messaging-accountant-${suffix}@example.test`,
      passwordHash: "integration-test-only-hash", role: "accountant", status: "active",
    },
    {
      tenantId: tenant._id, firstName: "Peer", lastName: "Teacher",
      email: `messaging-peer-teacher-${suffix}@example.test`,
      passwordHash: "integration-test-only-hash", role: "teacher", status: "active",
    },
  ]);
  userIds.push(...users.map((user) => user._id));
  [teacher, accountant, peerTeacher] = users;

  const staff = await Staff.create({
    tenantId: tenant._id, userId: accountant._id,
    firstName: "Messaging", lastName: "Accountant",
    employeeType: "non_teaching", designation: "Accountant",
    employmentType: "full_time", joiningDate: new Date(),
    employmentStatus: "active",
  });
  staffIds.push(staff._id);
}

async function createConversationFromTeacher() {
  return createDirectConversation({
    tenantId: tenant._id,
    senderUserId: teacher._id,
    senderRole: "teacher",
    recipientUserId: accountant._id,
    recipientRole: "accountant",
  });
}

integrationDescribe("direct conversation creation MongoDB integration", () => {
  let topology;

  beforeAll(async () => {
    const match = testMongoUri.match(/^mongodb(?:\+srv)?:\/\/[^/]+\/([^?]+)/);
    if (!match || decodeURIComponent(match[1]) !== TEST_DATABASE) {
      throw new Error(`Safety stop: expected ${TEST_DATABASE}`);
    }
    await mongoose.connect(testMongoUri, { serverSelectionTimeoutMS: 10000 });
    if (mongoose.connection.name !== TEST_DATABASE) {
      throw new Error("Safety stop: connected to unexpected database");
    }
    topology = await mongoose.connection.db.admin().command({ hello: 1 });
    if (!topology.setName && topology.msg !== "isdbgrid") {
      throw new Error("MONGO_TEST_URI must support multi-document transactions");
    }
    await Promise.all([
      Tenant.init(), User.init(), Staff.init(), Conversation.init(), ConversationMember.init(),
      Message.init(), MessageReceipt.init(), MessageEventOutbox.init(),
    ]);
    await createParticipants();
  }, 30000);

  afterAll(async () => {
    if (mongoose.connection.readyState === 1) {
      if (conversationIds.length) {
        await MessageEventOutbox.deleteMany({ tenantId: tenant._id, conversationId: { $in: conversationIds } });
        await MessageReceipt.deleteMany({ tenantId: tenant._id, conversationId: { $in: conversationIds } });
        await Message.deleteMany({ tenantId: tenant._id, conversationId: { $in: conversationIds } });
        await ConversationMember.deleteMany({ tenantId: tenant._id, conversationId: { $in: conversationIds } });
        await Conversation.deleteMany({ _id: { $in: conversationIds }, tenantId: tenant._id });
      }
      if (staffIds.length) await Staff.deleteMany({ _id: { $in: staffIds }, tenantId: tenant._id });
      if (userIds.length) await User.deleteMany({ _id: { $in: userIds }, tenantId: tenant._id });
      if (tenantIds.length) await Tenant.deleteMany({ _id: { $in: tenantIds } });
      await mongoose.disconnect();
    }
  }, 30000);

  beforeEach(async () => {
    await MessageEventOutbox.deleteMany({ tenantId: tenant._id });
    await MessageReceipt.deleteMany({ tenantId: tenant._id });
    await Message.deleteMany({ tenantId: tenant._id });
    await ConversationMember.deleteMany({ tenantId: tenant._id });
    await Conversation.deleteMany({ tenantId: tenant._id, type: "staff_direct" });
    await Staff.updateOne({ _id: staffIds[0], tenantId: tenant._id }, { $set: { employmentStatus: "active" } });
    conversationIds.length = 0;
  });

  it("confirms the test MongoDB deployment supports transactions", () => {
    expect(Boolean(topology.setName || topology.msg === "isdbgrid")).toBe(true);
  });

  it("creates one conversation and both active memberships atomically", async () => {
    const result = await createConversationFromTeacher();
    conversationIds.push(result.conversation._id);
    expect(result.created).toBe(true);
    expect(result.conversation.type).toBe("staff_direct");

    const members = await ConversationMember.find({
      tenantId: tenant._id, conversationId: result.conversation._id,
    }).lean();
    expect(members).toHaveLength(2);
    expect(members.every((member) => member.status === "active")).toBe(true);
    expect(new Set(members.map((member) => String(member.userId))).size).toBe(2);
  }, 30000);

  it("creates same-role teacher conversations without student context", async () => {
    const result = await createDirectConversation({
      tenantId: tenant._id,
      senderUserId: teacher._id,
      senderRole: "teacher",
      recipientUserId: peerTeacher._id,
      recipientRole: "teacher",
    });
    conversationIds.push(result.conversation._id);
    expect(result.created).toBe(true);
    expect(result.conversation.type).toBe("staff_direct");
    expect(result.conversation.contextType).toBe("none");
    expect(result.conversation.studentId).toBeUndefined();
    expect(await ConversationMember.countDocuments({
      tenantId: tenant._id, conversationId: result.conversation._id, status: "active",
    })).toBe(2);
  }, 30000);

  it("rolls back the conversation if membership persistence fails", async () => {
    const originalCreate = ConversationMember.create.bind(ConversationMember);
    const createSpy = vi.spyOn(ConversationMember, "create").mockImplementationOnce(
      async (documents, options) => {
        await originalCreate([documents[0]], options);
        throw new Error("injected membership write failure");
      },
    );
    try {
      await expect(createDirectConversation({
        tenantId: tenant._id,
        senderUserId: teacher._id,
        senderRole: "teacher",
        recipientUserId: accountant._id,
        recipientRole: "accountant",
      })).rejects.toThrow("injected membership write failure");
    } finally {
      createSpy.mockRestore();
    }

    const conversations = await Conversation.find({
      tenantId: tenant._id, type: "staff_direct",
    }).lean();
    const members = await ConversationMember.find({ tenantId: tenant._id }).lean();
    expect(conversations).toHaveLength(0);
    expect(members).toHaveLength(0);
  }, 30000);

  it("converges concurrent opposite-direction requests on one conversation", async () => {
    const [first, second] = await Promise.all([
      createDirectConversation({
        tenantId: tenant._id,
        senderUserId: teacher._id,
        senderRole: "teacher",
        recipientUserId: accountant._id,
        recipientRole: "accountant",
      }),
      createDirectConversation({
        tenantId: tenant._id,
        senderUserId: accountant._id,
        senderRole: "accountant",
        recipientUserId: teacher._id,
        recipientRole: "teacher",
      }),
    ]);
    conversationIds.push(first.conversation._id);
    expect(String(first.conversation._id)).toBe(String(second.conversation._id));
    expect(await Conversation.countDocuments({
      tenantId: tenant._id, type: "staff_direct",
    })).toBe(1);
    expect(await ConversationMember.countDocuments({
      tenantId: tenant._id, conversationId: first.conversation._id, status: "active",
    })).toBe(2);
  }, 30000);

  it("writes message, recipient receipt, metadata and outbox atomically", async () => {
    const createdConversation = await createConversationFromTeacher();
    conversationIds.push(createdConversation.conversation._id);
    const result = await sendConversationMessage({
      tenantId: tenant._id,
      conversationId: createdConversation.conversation._id,
      senderUserId: teacher._id,
      senderRole: "teacher",
      body: "  Transactional hello  ",
      clientMessageId: "integration-send-1",
    });
    expect(result.created).toBe(true);
    expect(result.message.body).toBe("Transactional hello");
    expect(await Message.countDocuments({ tenantId: tenant._id })).toBe(1);
    expect(await MessageReceipt.countDocuments({ tenantId: tenant._id, messageId: result.message._id, userId: accountant._id })).toBe(1);
    expect(await MessageEventOutbox.countDocuments({ tenantId: tenant._id, messageId: result.message._id, eventType: "message.created" })).toBe(1);
    const conversation = await Conversation.findById(createdConversation.conversation._id).lean();
    expect(String(conversation.lastMessageId)).toBe(String(result.message._id));
    expect(conversation.lastMessagePreview).toBe("Transactional hello");
  }, 30000);

  it("returns the original message for a repeated client id", async () => {
    const createdConversation = await createConversationFromTeacher();
    conversationIds.push(createdConversation.conversation._id);
    const input = {
      tenantId: tenant._id,
      conversationId: createdConversation.conversation._id,
      senderUserId: teacher._id,
      senderRole: "teacher",
      body: "Retry-safe message",
      clientMessageId: "integration-idempotent-1",
    };
    const first = await sendConversationMessage(input);
    const retry = await sendConversationMessage(input);
    expect(first.created).toBe(true);
    expect(retry.created).toBe(false);
    expect(String(retry.message._id)).toBe(String(first.message._id));
    expect(await Message.countDocuments({ tenantId: tenant._id })).toBe(1);
    expect(await MessageEventOutbox.countDocuments({ tenantId: tenant._id })).toBe(1);
  }, 30000);

  it("rolls back the message and receipt when outbox persistence fails", async () => {
    const createdConversation = await createConversationFromTeacher();
    conversationIds.push(createdConversation.conversation._id);
    const createSpy = vi.spyOn(MessageEventOutbox, "create").mockImplementationOnce(
      async () => { throw new Error("injected outbox write failure"); },
    );
    try {
      await expect(sendConversationMessage({
        tenantId: tenant._id,
        conversationId: createdConversation.conversation._id,
        senderUserId: teacher._id,
        senderRole: "teacher",
        body: "Must roll back",
      })).rejects.toThrow("injected outbox write failure");
    } finally {
      createSpy.mockRestore();
    }
    expect(await Message.countDocuments({ tenantId: tenant._id })).toBe(0);
    expect(await MessageReceipt.countDocuments({ tenantId: tenant._id })).toBe(0);
    expect(await MessageEventOutbox.countDocuments({ tenantId: tenant._id })).toBe(0);
    const conversation = await Conversation.findById(createdConversation.conversation._id).lean();
    expect(conversation.lastMessageId).toBeNull();
  }, 30000);

  it("blocks sending when an active recipient's staff eligibility has been revoked", async () => {
    const createdConversation = await createConversationFromTeacher();
    conversationIds.push(createdConversation.conversation._id);
    await Staff.updateOne({ _id: staffIds[0], tenantId: tenant._id }, { $set: { employmentStatus: "terminated" } });
    await expect(sendConversationMessage({
      tenantId: tenant._id,
      conversationId: createdConversation.conversation._id,
      senderUserId: teacher._id,
      senderRole: "teacher",
      body: "Should not be delivered",
    })).rejects.toMatchObject({ code: "MESSAGING_RECIPIENT_INACTIVE" });
    expect(await Message.countDocuments({ tenantId: tenant._id })).toBe(0);
  }, 30000);


  it("edits and soft-deletes only the sender's message with lifecycle events", async () => {
    const createdConversation = await createConversationFromTeacher();
    conversationIds.push(createdConversation.conversation._id);
    const sent = await sendConversationMessage({
      tenantId: tenant._id, conversationId: createdConversation.conversation._id,
      senderUserId: teacher._id, senderRole: "teacher", body: "Original text",
    });
    const edited = await editConversationMessage({
      tenantId: tenant._id, conversationId: createdConversation.conversation._id,
      messageId: sent.message._id, userId: teacher._id, role: "teacher", body: "Corrected text",
    });
    expect(edited.body).toBe("Corrected text");
    expect(edited.status).toBe("edited");
    await expect(editConversationMessage({
      tenantId: tenant._id, conversationId: createdConversation.conversation._id,
      messageId: sent.message._id, userId: accountant._id, role: "accountant", body: "Unauthorized edit",
    })).rejects.toMatchObject({ code: "MESSAGE_EDIT_FORBIDDEN" });

    const deleted = await deleteConversationMessage({
      tenantId: tenant._id, conversationId: createdConversation.conversation._id,
      messageId: sent.message._id, userId: teacher._id, role: "teacher",
    });
    expect(deleted.status).toBe("deleted");
    expect(await MessageEventOutbox.countDocuments({
      tenantId: tenant._id, messageId: sent.message._id,
      eventType: { $in: ["message.edited", "message.deleted"] },
    })).toBe(2);
  }, 30000);

  it("records read receipts and the recipient's membership cursor", async () => {
    const createdConversation = await createConversationFromTeacher();
    conversationIds.push(createdConversation.conversation._id);
    const sent = await sendConversationMessage({
      tenantId: tenant._id, conversationId: createdConversation.conversation._id,
      senderUserId: teacher._id, senderRole: "teacher", body: "Please review",
    });
    const read = await markConversationMessagesRead({
      tenantId: tenant._id, conversationId: createdConversation.conversation._id,
      userId: accountant._id, role: "accountant",
    });
    expect(read.read).toBe(true);
    expect(read.updatedReceipts).toBe(1);
    const receipt = await MessageReceipt.findOne({
      tenantId: tenant._id, messageId: sent.message._id, userId: accountant._id,
    }).lean();
    expect(receipt.readAt).toBeInstanceOf(Date);
    const membership = await ConversationMember.findOne({
      tenantId: tenant._id, conversationId: createdConversation.conversation._id,
      userId: accountant._id,
    }).lean();
    expect(String(membership.lastReadMessageId)).toBe(String(sent.message._id));
    expect(membership.lastReadAt).toBeInstanceOf(Date);
  }, 30000);

});
