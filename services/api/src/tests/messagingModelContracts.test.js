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
    expect(ConversationPolicy.schema.path("studentMessagingEnabled").defaultValue).toBe(false);
    expect(ConversationPolicy.schema.path("studentPeerMessagingEnabled").defaultValue).toBe(false);
    expect(ConversationPolicy.schema.path("attachmentsEnabled").defaultValue).toBe(false);
  });

  it("preserves legacy conversation requirements while adding unified conversation types", async () => {
    expect(Conversation.schema.path("type").enumValues).toContain("parent_teacher");
    expect(Conversation.schema.path("type").enumValues).toContain("class_group");
    expect(Conversation.schema.path("type").defaultValue).toBe("parent_teacher");
    expect(Conversation.schema.path("studentId").isRequired).toBe(true);
    expect(Conversation.schema.path("guardianId").isRequired).toBe(true);
    expect(hasIndex(Conversation, { tenantId: 1, contextType: 1, contextId: 1, status: 1 })).toBe(true);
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
