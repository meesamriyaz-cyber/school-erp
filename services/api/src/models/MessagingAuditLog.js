import mongoose from "mongoose";

const messagingAuditSchema = new mongoose.Schema({
  tenantId: { type: mongoose.Schema.Types.ObjectId, ref: "Tenant", required: true, immutable: true },
  conversationId: { type: mongoose.Schema.Types.ObjectId, ref: "Conversation", required: true, immutable: true },
  actorUserId: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true, immutable: true },
  actorRole: { type: String, required: true, immutable: true },
  targetUserId: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null, immutable: true },
  action: { type: String, enum: [
    "group.created", "member.invited", "member.invitation_accepted", "member.invitation_declined",
    "member.left", "member.removed", "member.blocked", "member.promoted", "member.demoted", "member.ownership_transferred",
    "conversation.closed", "conversation.archived", "conversation.reopened",
    "attachment.uploaded", "attachment.scanned", "attachment.downloaded", "attachment.deleted", "attachment.expired",
    "export.requested", "export.generated", "export.downloaded", "export.expired",
  ], required: true, immutable: true },
  previousValue: { type: String, default: null, maxlength: 80, immutable: true },
  newValue: { type: String, default: null, maxlength: 80, immutable: true },
}, { timestamps: { createdAt: true, updatedAt: false }, versionKey: false, strict: "throw" });

messagingAuditSchema.pre("save", function immutableAuditRecord() {
  if (!this.isNew && this.isModified()) throw new Error("Messaging audit records are immutable");
});

const MessagingAuditLog = mongoose.models.MessagingAuditLog
  || mongoose.model("MessagingAuditLog", messagingAuditSchema);

export default MessagingAuditLog;
