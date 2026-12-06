import { describe, expect, it } from "vitest";

import Conversation from "../models/Conversation.js";
import Message from "../models/Message.js";
import ConversationMember from "../models/ConversationMember.js";
import MessageReceipt from "../models/MessageReceipt.js";
import MessageAttachment from "../models/MessageAttachment.js";
import MessageEventOutbox from "../models/MessageEventOutbox.js";
import ConversationPolicy from "../models/ConversationPolicy.js";

const hasIndex = (model, expectedKeys, options = {}) =>
  model.schema.indexes().some(([keys, indexOptions]) =>
    JSON.stringify(Object.entries(keys)) === JSON.stringify(Object.entries(expectedKeys))
    && Object.entries(options).every(([key, value]) =>
      JSON.stringify(indexOptions[key]) === JSON.stringify(value)
    )
  );

describe("unified messaging model contracts", () => {
  it("enforces one membership record per tenant conversation and user", () => {
    expect(hasIndex(
      ConversationMember,
      { tenantId: 1, conversationId: 1, userId: 1 },
      { unique: true, name: "unique_conversation_member" },
    )).toBe(true);
  });

  it("enforces deterministic uniqueness for unified one-to-one conversations", () => {
    expect(hasIndex(
      Conversation,
      { tenantId: 1, type: 1, directKey: 1 },
      {
        unique: true,
        name: "unique_unified_direct_conversation",
        partialFilterExpression: { directKey: { $type: "string" } },
      },
    )).toBe(true);
    expect(Conversation.schema.path("directKey").options.immutable).toBe(true);
  });

  it("supports indexed user inbox and active conversation membership queries", () => {
    expect(hasIndex(ConversationMember, { tenantId: 1, userId: 1, status: 1, updatedAt: -1 })).toBe(true);
    expect(hasIndex(ConversationMember, { tenantId: 1, conversationId: 1, status: 1, joinedAt: 1 })).toBe(true);
  });

  it("enforces one receipt per message recipient", () => {
    expect(hasIndex(
      MessageReceipt,
      { tenantId: 1, messageId: 1, userId: 1 },
      { unique: true, name: "unique_message_recipient_receipt" },
    )).toBe(true);
  });

  it("indexes private attachment lookups by tenant and conversation/message", () => {
    expect(hasIndex(MessageAttachment, { tenantId: 1, conversationId: 1, createdAt: -1 })).toBe(true);
    expect(hasIndex(MessageAttachment, { tenantId: 1, messageId: 1 })).toBe(true);
  });

  it("enforces tenant-scoped outbox event idempotency and worker polling", () => {
    expect(hasIndex(
      MessageEventOutbox,
      { tenantId: 1, eventId: 1 },
      { unique: true, name: "unique_tenant_message_event" },
    )).toBe(true);
    expect(hasIndex(MessageEventOutbox, { status: 1, nextAttemptAt: 1, createdAt: 1 })).toBe(true);
    expect(hasIndex(MessageEventOutbox, { status: 1, processingStartedAt: 1, createdAt: 1 })).toBe(true);
  });

  it("allows exactly one policy document per tenant", () => {
    expect(ConversationPolicy.schema.path("tenantId").options.unique).toBe(true);
    expect(ConversationPolicy.schema.path("studentMessagingEnabled").defaultValue).toBe(true);
    expect(ConversationPolicy.schema.path("studentPeerMessagingEnabled").defaultValue).toBe(false);
    expect(ConversationPolicy.schema.path("attachmentsEnabled").defaultValue).toBe(false);
    for (const role of ["school_admin", "principal", "teacher", "accountant", "librarian", "transport_manager", "parent", "student"]) {
      expect(ConversationPolicy.schema.path("attachmentRolePermissions." + role).defaultValue).toBe(false);
    }
  });

  it("preserves legacy conversation requirements while adding unified conversation types", async () => {
    expect(Conversation.schema.path("type").enumValues).toContain("parent_teacher");
    expect(Conversation.schema.path("type").enumValues).toContain("class_group");
    expect(Conversation.schema.path("type").defaultValue).toBe("parent_teacher");
    expect(Conversation.schema.path("studentId").options.required).toBeTypeOf("function");
    expect(Conversation.schema.path("guardianId").options.required).toBeTypeOf("function");
    expect(hasIndex(Conversation, { tenantId: 1, contextType: 1, contextId: 1, status: 1 })).toBe(true);
  });

  it("validates non-parent-teacher conversation documents without fabricated legacy references", async () => {
    const conversation = new Conversation({
      tenantId: "507f1f77bcf86cd799439011",
      type: "class_group",
      contextType: "class",
      contextId: "507f1f77bcf86cd799439012",
      createdBy: "507f1f77bcf86cd799439013",
    });
    await expect(conversation.validate()).resolves.toBeUndefined();
    expect(conversation.studentId).toBeUndefined();
    expect(conversation.guardianId).toBeUndefined();
    expect(conversation.teacherUserId).toBeUndefined();
  });

  it("continues to require every legacy relationship reference for parent-teacher conversations", async () => {
    const conversation = new Conversation({
      tenantId: "507f1f77bcf86cd799439011",
      type: "parent_teacher",
      createdBy: "507f1f77bcf86cd799439013",
    });
    await expect(conversation.validate()).rejects.toMatchObject({
      errors: {
        studentId: expect.anything(),
        enrollmentId: expect.anything(),
        guardianId: expect.anything(),
        parentUserId: expect.anything(),
        teacherUserId: expect.anything(),
        teacherAssignmentId: expect.anything(),
      },
    });
  });

  it("limits conversation-key uniqueness to legacy parent-teacher documents", () => {
    const legacyUniqueIndex = Conversation.schema.indexes().find(([keys, options]) =>
      options.name === "unique_parent_teacher_conversation_legacy_only"
      && options.unique === true
    );
    expect(legacyUniqueIndex).toBeDefined();
    expect(legacyUniqueIndex[0]).toEqual({ tenantId: 1, studentId: 1, guardianId: 1, teacherUserId: 1 });
    expect(legacyUniqueIndex[1].partialFilterExpression).toEqual({
      type: "parent_teacher",
    });
  });

  it("supports extended message roles and sender-scoped client idempotency", () => {
    expect(Message.schema.path("senderRole").enumValues).toContain("student");
    expect(Message.schema.path("senderRole").enumValues).toContain("principal");
    expect(Message.schema.path("senderRole").enumValues).not.toContain("platform_admin");
    expect(Message.schema.path("messageType").defaultValue).toBe("text");
    expect(hasIndex(
      Message,
      { tenantId: 1, conversationId: 1, senderUserId: 1, clientMessageId: 1 },
      { unique: true, name: "unique_sender_client_message", partialFilterExpression: { clientMessageId: { $type: "string" } } },
    )).toBe(true);
  });

  it("rejects unsupported membership and outbox states at schema level", async () => {
    const member = new ConversationMember({
      tenantId: "507f1f77bcf86cd799439011",
      conversationId: "507f1f77bcf86cd799439012",
      userId: "507f1f77bcf86cd799439013",
      roleAtJoin: "student",
      status: "superuser",
    });
    const outbox = new MessageEventOutbox({
      tenantId: "507f1f77bcf86cd799439011",
      eventId: "event-1",
      eventType: "arbitrary.event",
      conversationId: "507f1f77bcf86cd799439012",
    });
    await expect(member.validate()).rejects.toHaveProperty("errors.status");
    await expect(outbox.validate()).rejects.toHaveProperty("errors.eventType");
  });
});
