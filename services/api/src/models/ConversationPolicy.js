import mongoose from "mongoose";

const conversationPolicySchema = new mongoose.Schema({
  tenantId: { type: mongoose.Schema.Types.ObjectId, ref: "Tenant", required: true, unique: true, immutable: true },
  messagingEnabled: { type: Boolean, default: true },
  studentMessagingEnabled: { type: Boolean, default: true },
  teacherStudentMessagingEnabled: { type: Boolean, default: true },
  studentAllowedRecipientRoles: {
    type: [{ type: String, enum: ["teacher", "principal", "school_admin"] }],
    default: ["teacher"],
  },
  studentPeerMessagingEnabled: { type: Boolean, default: false },
  parentPeerMessagingEnabled: { type: Boolean, default: false },
  parentGroupMessagingEnabled: { type: Boolean, default: false },
  classGroupMessagingEnabled: { type: Boolean, default: false },
  staffGroupMessagingEnabled: { type: Boolean, default: true },
  attachmentsEnabled: { type: Boolean, default: false },
  studentAttachmentsEnabled: { type: Boolean, default: false },
  attachmentRolePermissions: {
    school_admin: { type: Boolean, default: false },
    principal: { type: Boolean, default: false },
    teacher: { type: Boolean, default: false },
    accountant: { type: Boolean, default: false },
    librarian: { type: Boolean, default: false },
    transport_manager: { type: Boolean, default: false },
    parent: { type: Boolean, default: false },
    student: { type: Boolean, default: false },
  },
  attachmentConversationTypePermissions: {
    parent_teacher: { type: Boolean, default: true },
    student_teacher: { type: Boolean, default: true },
    direct: { type: Boolean, default: true },
    staff_direct: { type: Boolean, default: true },
    group: { type: Boolean, default: true },
    class_group: { type: Boolean, default: true },
    staff_group: { type: Boolean, default: true },
    parent_group: { type: Boolean, default: true },
  },
  permittedHoursEnabled: { type: Boolean, default: false },
  permittedStartTime: { type: String, default: "07:00", match: /^(?:[01]\d|2[0-3]):[0-5]\d$/ },
  permittedEndTime: { type: String, default: "20:00", match: /^(?:[01]\d|2[0-3]):[0-5]\d$/ },
  timezone: { type: String, default: null, maxlength: 80 },
  retentionDays: { type: Number, default: null, min: 1 },
  moderationEnabled: { type: Boolean, default: true },
  updatedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
}, { timestamps: true, versionKey: false, strict: "throw" });

const ConversationPolicy = mongoose.models.ConversationPolicy
  || mongoose.model("ConversationPolicy", conversationPolicySchema);

export default ConversationPolicy;
