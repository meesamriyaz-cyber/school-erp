import { describe, expect, it } from "vitest";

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

  it("rejects unsupported membership and outbox states at schema level", () => {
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
    expect(member.validateSync()?.errors.status).toBeTruthy();
    expect(outbox.validateSync()?.errors.eventType).toBeTruthy();
  });
});
