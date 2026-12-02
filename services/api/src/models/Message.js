import mongoose from "mongoose";

export const MESSAGE_SENDER_ROLES = [
  "school_admin",
  "principal",
  "teacher",
  "accountant",
  "librarian",
  "transport_manager",
  "student",
  "parent",
];
export const MESSAGE_TYPES = ["text", "image", "file", "system"];
export const MESSAGE_STATUSES = ["active", "edited", "deleted", "quarantined"];

const messageSchema = new mongoose.Schema({
  tenantId: { type: mongoose.Schema.Types.ObjectId, ref: "Tenant", required: true, immutable: true },
  conversationId: { type: mongoose.Schema.Types.ObjectId, ref: "Conversation", required: true, immutable: true },
  senderUserId: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true, immutable: true },
  senderRole: { type: String, enum: MESSAGE_SENDER_ROLES, required: true, immutable: true },
  body: { type: String, required: true, trim: true, minlength: 1, maxlength: 5000 },
  readAt: { type: Date, default: null },

  // Optional client-generated key makes retries safe without changing legacy clients.
  clientMessageId: { type: String, default: null, maxlength: 120, immutable: true },
  messageType: { type: String, enum: MESSAGE_TYPES, default: "text", required: true },
  attachmentIds: {
    type: [{ type: mongoose.Schema.Types.ObjectId, ref: "MessageAttachment" }],
    default: [],
  },
  replyToMessageId: { type: mongoose.Schema.Types.ObjectId, ref: "Message", default: null, immutable: true },
  status: { type: String, enum: MESSAGE_STATUSES, default: "active", required: true },
  editedAt: { type: Date, default: null },
  editedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
  deletedAt: { type: Date, default: null },
  deletedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
}, { timestamps: true, versionKey: false, strict: "throw" });

messageSchema.index({ tenantId: 1, conversationId: 1, createdAt: 1, _id: 1 });
messageSchema.index({ tenantId: 1, conversationId: 1, readAt: 1 });
messageSchema.index(
  { tenantId: 1, conversationId: 1, senderUserId: 1, clientMessageId: 1 },
  {
    unique: true,
    partialFilterExpression: { clientMessageId: { $type: "string" } },
    name: "unique_sender_client_message",
  },
);
messageSchema.index({ tenantId: 1, conversationId: 1, status: 1, createdAt: -1 });

const Message = mongoose.models.Message || mongoose.model("Message", messageSchema);
export default Message;
