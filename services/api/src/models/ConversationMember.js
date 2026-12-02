import mongoose from "mongoose";

export const CONVERSATION_MEMBER_STATUSES = ["invited", "active", "left", "removed", "blocked"];
export const CONVERSATION_MEMBER_TYPES = ["owner", "moderator", "member"];

const conversationMemberSchema = new mongoose.Schema({
  tenantId: { type: mongoose.Schema.Types.ObjectId, ref: "Tenant", required: true, immutable: true },
  conversationId: { type: mongoose.Schema.Types.ObjectId, ref: "Conversation", required: true, immutable: true },
  userId: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true, immutable: true },
  roleAtJoin: {
    type: String,
    enum: ["school_admin", "principal", "teacher", "accountant", "librarian", "transport_manager", "student", "parent"],
    required: true,
    immutable: true,
  },
  memberType: { type: String, enum: CONVERSATION_MEMBER_TYPES, default: "member", required: true },
  status: { type: String, enum: CONVERSATION_MEMBER_STATUSES, default: "active", required: true },
  joinedAt: { type: Date, default: Date.now },
  invitedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
  leftAt: { type: Date, default: null },
  removedAt: { type: Date, default: null },
  removedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
  lastReadMessageId: { type: mongoose.Schema.Types.ObjectId, ref: "Message", default: null },
  lastReadAt: { type: Date, default: null },
  notificationPreference: { type: String, enum: ["all", "mentions", "muted"], default: "all" },
}, { timestamps: true, versionKey: false, strict: "throw" });

conversationMemberSchema.index(
  { tenantId: 1, conversationId: 1, userId: 1 },
  { unique: true, name: "unique_conversation_member" },
);
conversationMemberSchema.index(
  { tenantId: 1, userId: 1, status: 1, updatedAt: -1 },
  { name: "user_conversation_memberships" },
);
conversationMemberSchema.index(
  { tenantId: 1, conversationId: 1, status: 1, joinedAt: 1 },
  { name: "conversation_active_members" },
);

const ConversationMember = mongoose.models.ConversationMember
  || mongoose.model("ConversationMember", conversationMemberSchema);

export default ConversationMember;
