import dotenv from "dotenv";
dotenv.config({ path: new URL("../../.env", import.meta.url), override: false });

import mongoose from "mongoose";
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import env from "../config/env.js";
import Tenant from "../models/Tenant.js";
import User from "../models/User.js";
import Staff from "../models/Staff.js";
import Conversation from "../models/Conversation.js";
import ConversationMember from "../models/ConversationMember.js";
import { createDirectConversation } from "../services/messagingConversationCreationService.js";

const TEST_DATABASE = "school-erp-test";
const integrationDescribe = env.mongoUri ? describe : describe.skip;
const tenantIds = [];
const userIds = [];
const staffIds = [];
const conversationIds = [];

let tenant;
let teacher;
let accountant;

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
  ]);
  userIds.push(...users.map((user) => user._id));
  [teacher, accountant] = users;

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
    if (env.nodeEnv !== "test") throw new Error("Safety stop: NODE_ENV=test is required");
    const match = env.mongoUri.match(/^mongodb(?:\\+srv)?:\\/\\/[^/]+\\/([^?]+)/);
    if (!match || decodeURIComponent(match[1]) !== TEST_DATABASE) {
      throw new Error(`Safety stop: expected ${TEST_DATABASE}`);
    }
    await mongoose.connect(env.mongoUri, { serverSelectionTimeoutMS: 10000 });
    if (mongoose.connection.name !== TEST_DATABASE) {
      throw new Error("Safety stop: connected to unexpected database");
    }
    topology = await mongoose.connection.db.admin().command({ hello: 1 });
    if (!topology.setName && topology.msg !== "isdbgrid") {
      throw new Error("MONGO_TEST_URI must support multi-document transactions");
    }
    await Promise.all([
      Tenant.init(), User.init(), Staff.init(), Conversation.init(), ConversationMember.init(),
    ]);
    await createParticipants();
  }, 30000);

  afterAll(async () => {
    if (mongoose.connection.readyState === 1) {
      if (conversationIds.length) {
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
    await ConversationMember.deleteMany({ tenantId: tenant._id });
    await Conversation.deleteMany({ tenantId: tenant._id, type: "staff_direct" });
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
});
