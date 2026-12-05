import mongoose from "mongoose";

export const CONVERSATION_EXPORT_STATUSES = ["pending", "processing", "completed", "failed", "expired"];

const conversationExportSchema = new mongoose.Schema({
  tenantId: { type: mongoose.Schema.Types.ObjectId, ref: "Tenant", required: true, immutable: true },
  conversationId: { type: mongoose.Schema.Types.ObjectId, ref: "Conversation", required: true, immutable: true },
  requestedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true, immutable: true },
  requestedByRole: { type: String, required: true, immutable: true },
  rangeStart: { type: Date, required: true, immutable: true },
  rangeEnd: { type: Date, required: true, immutable: true },
  status: { type: String, enum: CONVERSATION_EXPORT_STATUSES, default: "pending", required: true },
  storageKey: { type: String, default: null, select: false },
  recordCount: { type: Number, default: 0, min: 0 },
  requestedAt: { type: Date, default: Date.now, immutable: true },
  generatedAt: { type: Date, default: null },
  expiresAt: { type: Date, required: true },
  processingStartedAt: { type: Date, default: null },
  processingToken: { type: String, default: null, select: false },
  lastErrorCode: { type: String, default: null, maxlength: 80 },
}, { timestamps: true, versionKey: false, strict: "throw" });

conversationExportSchema.index({ tenantId: 1, conversationId: 1, requestedBy: 1, createdAt: -1 });
conversationExportSchema.index({ status: 1, processingStartedAt: 1, createdAt: 1 });
conversationExportSchema.index({ status: 1, expiresAt: 1 });

const ConversationExport = mongoose.models.ConversationExport
  || mongoose.model("ConversationExport", conversationExportSchema);

export default ConversationExport;
