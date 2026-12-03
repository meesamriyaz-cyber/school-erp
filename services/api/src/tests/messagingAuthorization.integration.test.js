import dotenv from "dotenv";
dotenv.config({ path: new URL("../../.env", import.meta.url), override: false });

import mongoose from "mongoose";
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import Tenant from "../models/Tenant.js";
import User from "../models/User.js";
import Guardian from "../models/Guardian.js";
import StudentGuardian from "../models/StudentGuardian.js";
import Conversation from "../models/Conversation.js";
import ConversationMember from "../models/ConversationMember.js";
import { authorizeConversationMember } from "../services/messagingAuthorizationService.js";

const TEST_DATABASE = "school-erp-test";
const testMongoUri = process.env.MONGO_TEST_URI?.trim() || "";
const integrationDescribe = testMongoUri ? describe : describe.skip;

let tenant;
let parent;
let guardian;
let conversation;
let targetRelationship;
let siblingRelationship;

integrationDescribe("unified messaging parent relationship authorization", () => {
  beforeAll(async () => {
    const match = testMongoUri.match(/^mongodb(?:\\+srv)?:\\/\\/[^/]+\\/([^?]+)/);
    if (!match || decodeURIComponent(match[1]) !== TEST_DATABASE) {
      throw new Error(`Safety stop: expected ${TEST_DATABASE}`);
    }

    await mongoose.connect(testMongoUri, { serverSelectionTimeoutMS: 10000 });
    if (mongoose.connection.name !== TEST_DATABASE) {
      throw new Error("Safety stop: connected to unexpected database");
    }

    const suffix = randomUUID().replaceAll("-", "").slice(0, 16);
    tenant = await Tenant.create({
      name: `Messaging Authorization ${suffix}`,
      slug: `messaging-auth-${suffix}`,
      status: "active",
    });
    parent = await User.create({
      tenantId: tenant._id,
      firstName: "Authorization",
      lastName: "Parent",
      email: `messaging-parent-${suffix}@example.test`,
      passwordHash: "integration-test-only-hash",
      role: "parent",
      status: "active",
    });
    guardian = await Guardian.create({
      tenantId: tenant._id,
      userId: parent._id,
      firstName: "Authorization",
      lastName: "Guardian",
      status: "active",
    });

    const targetStudentId = new mongoose.Types.ObjectId();
    const siblingStudentId = new mongoose.Types.ObjectId();
    targetRelationship = await StudentGuardian.create({
      tenantId: tenant._id,
      studentId: targetStudentId,
      guardianId: guardian._id,
      relationship: "mother",
      isPrimary: true,
      canAccessPortal: true,
      receivesCommunication: true,
      status: "active",
    });
    siblingRelationship = await StudentGuardian.create({
      tenantId: tenant._id,
      studentId: siblingStudentId,
      guardianId: guardian._id,
      relationship: "mother",
      canAccessPortal: true,
      receivesCommunication: true,
      status: "active",
    });

    conversation = await Conversation.create({
      tenantId: tenant._id,
      type: "parent_teacher",
      studentId: targetStudentId,
      enrollmentId: new mongoose.Types.ObjectId(),
      guardianId: guardian._id,
      parentUserId: parent._id,
      teacherUserId: new mongoose.Types.ObjectId(),
      teacherAssignmentId: new mongoose.Types.ObjectId(),
      createdBy: parent._id,
      status: "open",
    });
    await ConversationMember.create({
      tenantId: tenant._id,
      conversationId: conversation._id,
      userId: parent._id,
      roleAtJoin: "parent",
      memberType: "member",
      status: "active",
    });
  }, 30000);

  afterAll(async () => {
    if (mongoose.connection.readyState === 1) {
      if (conversation?._id) {
        await ConversationMember.deleteMany({ tenantId: tenant._id, conversationId: conversation._id });
        await Conversation.deleteOne({ _id: conversation._id, tenantId: tenant._id });
      }
      if (tenant?._id) {
        await StudentGuardian.deleteMany({ tenantId: tenant._id });
        await Guardian.deleteMany({ tenantId: tenant._id });
        await User.deleteMany({ tenantId: tenant._id });
        await Tenant.deleteOne({ _id: tenant._id });
      }
      await mongoose.disconnect();
    }
  }, 30000);

  it("requires an active relationship with the exact student in the conversation", async () => {
    const authorizationInput = {
      tenantId: tenant._id,
      userId: parent._id,
      role: "parent",
      conversation,
    };

    expect(await authorizeConversationMember(authorizationInput)).toBe(true);

    await StudentGuardian.updateOne(
      { _id: targetRelationship._id, tenantId: tenant._id },
      { $set: { status: "inactive" } },
    );

    // A separate active sibling relationship must not authorize this conversation.
    expect(await StudentGuardian.exists({
      _id: siblingRelationship._id,
      tenantId: tenant._id,
      status: "active",
    })).toBeTruthy();
    expect(await authorizeConversationMember(authorizationInput)).toBe(false);
  }, 30000);
});
