import mongoose from "mongoose";

export const MESSAGE_OUTBOX_STATUSES = ["pending", "processing", "delivered", "failed"];
export const MESSAGE_OUTBOX_EVENT_TYPES = [
  "message.created",
  "message.edited",
  "message.deleted",
  "member.added",
  "member.removed",
  "conversation.closed",
];

const messageEventOutboxSchema = new mongoose.Schema({
  tenantId: { type: mongoose.Schema.Types.ObjectId, ref: "Tenant", required: true, immutable: true },
  eventId: { type: String, required: true, immutable: true, maxlength: 120 },
  eventType: { type: String, enum: MESSAGE_OUTBOX_EVENT_TYPES, required: true, immutable: true },
  conversationId: { type: mongoose.Schema.Types.ObjectId, ref: "Conversation", required: true, immutable: true },
  messageId: { type: mongoose.Schema.Types.ObjectId, ref: "Message", default: null, immutable: true },
  payload: { type: mongoose.Schema.Types.Mixed, default: {}, immutable: true },
  status: { type: String, enum: MESSAGE_OUTBOX_STATUSES, default: "pending", required: true },
  attempts: { type: Number, default: 0, min: 0 },
  nextAttemptAt: { type: Date, default: Date.now },
  processingToken: { type: String, default: null, select: false },
  processingStartedAt: { type: Date, default: null },
  deliveredAt: { type: Date, default: null },
  lastError: { type: String, default: null, maxlength: 300 },
}, { timestamps: true, versionKey: false, strict: "throw" });

messageEventOutboxSchema.index(
  { tenantId: 1, eventId: 1 },
  { unique: true, name: "unique_tenant_message_event" },
);
messageEventOutboxSchema.index(
  { status: 1, nextAttemptAt: 1, createdAt: 1 },
  { name: "message_outbox_pending" },
);
messageEventOutboxSchema.index(
  { status: 1, processingStartedAt: 1, createdAt: 1 },
  { name: "message_outbox_expired_lease" },
);

const MessageEventOutbox = mongoose.models.MessageEventOutbox
  || mongoose.model("MessageEventOutbox", messageEventOutboxSchema);

export default MessageEventOutbox;
