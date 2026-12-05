import mongoose from "mongoose";

const messageAttachmentSchema = new mongoose.Schema({
  tenantId: { type: mongoose.Schema.Types.ObjectId, ref: "Tenant", required: true, immutable: true },
  conversationId: { type: mongoose.Schema.Types.ObjectId, ref: "Conversation", required: true, immutable: true },
  messageId: { type: mongoose.Schema.Types.ObjectId, ref: "Message", default: null },
  uploadedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true, immutable: true },
  storageKey: { type: String, required: true, immutable: true, maxlength: 500 },
  originalName: { type: String, required: true, maxlength: 180 },
  mimeType: { type: String, required: true, maxlength: 120 },
  sizeBytes: { type: Number, required: true, min: 1 },
  checksum: { type: String, default: null, maxlength: 128 },
  scanStatus: { type: String, enum: ["pending", "scanning", "clean", "rejected"], default: "pending", required: true },
  scanningAt: { type: Date, default: null },
  storageDeletedAt: { type: Date, default: null },
  status: { type: String, enum: ["active", "deleted", "quarantined"], default: "active", required: true },
}, { timestamps: true, versionKey: false, strict: "throw" });

messageAttachmentSchema.index(
  { tenantId: 1, conversationId: 1, createdAt: -1 },
  { name: "conversation_attachments" },
);
messageAttachmentSchema.index(
  { tenantId: 1, messageId: 1 },
  { name: "message_attachments" },
);

const MessageAttachment = mongoose.models.MessageAttachment
  || mongoose.model("MessageAttachment", messageAttachmentSchema);

export default MessageAttachment;
