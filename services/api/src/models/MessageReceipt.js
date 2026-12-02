import mongoose from "mongoose";

const messageReceiptSchema = new mongoose.Schema({
  tenantId: { type: mongoose.Schema.Types.ObjectId, ref: "Tenant", required: true, immutable: true },
  conversationId: { type: mongoose.Schema.Types.ObjectId, ref: "Conversation", required: true, immutable: true },
  messageId: { type: mongoose.Schema.Types.ObjectId, ref: "Message", required: true, immutable: true },
  userId: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true, immutable: true },
  deliveredAt: { type: Date, default: null },
  readAt: { type: Date, default: null },
}, { timestamps: true, versionKey: false, strict: "throw" });

messageReceiptSchema.index(
  { tenantId: 1, messageId: 1, userId: 1 },
  { unique: true, name: "unique_message_recipient_receipt" },
);
messageReceiptSchema.index(
  { tenantId: 1, conversationId: 1, userId: 1, readAt: 1 },
  { name: "conversation_user_receipts" },
);

const MessageReceipt = mongoose.models.MessageReceipt
  || mongoose.model("MessageReceipt", messageReceiptSchema);

export default MessageReceipt;
