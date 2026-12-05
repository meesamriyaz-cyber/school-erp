import mongoose from "mongoose";

export const CONVERSATION_TYPES = [
  "parent_teacher",
  "student_teacher",
  "direct",
  "staff_direct",
  "group",
  "class_group",
  "staff_group",
  "parent_group",
];

const conversationSchema = new mongoose.Schema({
  tenantId: { type: mongoose.Schema.Types.ObjectId, ref: "Tenant", required: true, immutable: true },

  // Legacy parent-teacher context. Required only for that conversation type.
  // These fields remain immutable so legacy relationship identity cannot drift.
  // General conversation persistence stays gated until the legacy unique index is
  // replaced through an explicit, verified database-index migration.
  studentId: { type: mongoose.Schema.Types.ObjectId, ref: "Student", required: function () { return this.type === "parent_teacher"; }, immutable: true },
  enrollmentId: { type: mongoose.Schema.Types.ObjectId, ref: "Enrollment", required: function () { return this.type === "parent_teacher"; }, immutable: true },
  guardianId: { type: mongoose.Schema.Types.ObjectId, ref: "Guardian", required: function () { return this.type === "parent_teacher"; }, immutable: true },
  parentUserId: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: function () { return this.type === "parent_teacher"; }, immutable: true },
  teacherUserId: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: function () { return this.type === "parent_teacher"; }, immutable: true },
  teacherAssignmentId: { type: mongoose.Schema.Types.ObjectId, ref: "TeacherAssignment", required: function () { return this.type === "parent_teacher"; }, immutable: true },

  // New unified conversation metadata. New conversation creation remains gated until
  // membership authorization and the legacy-index migration are implemented.
  type: { type: String, enum: CONVERSATION_TYPES, default: "parent_teacher", required: true },
  title: { type: String, trim: true, default: "", maxlength: 160 },
  description: { type: String, trim: true, default: "", maxlength: 1000 },
  contextType: { type: String, enum: ["none", "student", "class", "section", "academic_year", "custom"], default: "student", required: true },
  contextId: { type: mongoose.Schema.Types.ObjectId, default: null },
  // Deterministic key for new one-to-one conversations. Legacy parent_teacher
  // conversations retain their established compound unique index.
  directKey: { type: String, default: null, maxlength: 200, immutable: true },
  academicYearId: { type: mongoose.Schema.Types.ObjectId, ref: "AcademicYear", default: null },
  memberCount: { type: Number, default: 2, min: 0 },
  membershipRevision: { type: Number, default: 0, min: 0 },
  settings: {
    onlyAdminsCanPost: { type: Boolean, default: false },
    allowReplies: { type: Boolean, default: true },
  },
  lastMessageId: { type: mongoose.Schema.Types.ObjectId, ref: "Message", default: null },

  // Legacy status and unread counters remain authoritative for existing clients for now.
  status: { type: String, enum: ["open", "closed"], default: "open", required: true },
  lastMessageAt: { type: Date, default: null },
  lastMessagePreview: { type: String, default: "", maxlength: 180 },
  parentUnreadCount: { type: Number, default: 0, min: 0 },
  teacherUnreadCount: { type: Number, default: 0, min: 0 },
  createdBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true, immutable: true },
  closedAt: { type: Date, default: null },
  closedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
  archivedAt: { type: Date, default: null },
  archivedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
}, { timestamps: true, versionKey: false, strict: "throw" });

// The partial filter keeps the legacy uniqueness guarantee for parent-teacher
// conversations. The controlled index migration first backfills missing legacy
// type fields, then creates this supported equality-only partial index. Never use
// syncIndexes() as that migration.
conversationSchema.index(
  { tenantId: 1, studentId: 1, guardianId: 1, teacherUserId: 1 },
  {
    unique: true,
    name: "unique_parent_teacher_conversation_legacy_only",
    partialFilterExpression: { type: "parent_teacher" },
  },
);
conversationSchema.index(
  { tenantId: 1, type: 1, directKey: 1 },
  {
    unique: true,
    name: "unique_unified_direct_conversation",
    partialFilterExpression: { directKey: { $type: "string" } },
  },
);
conversationSchema.index({ tenantId: 1, parentUserId: 1, status: 1, lastMessageAt: -1 });
conversationSchema.index({ tenantId: 1, teacherUserId: 1, status: 1, lastMessageAt: -1 });
conversationSchema.index({ tenantId: 1, status: 1, lastMessageAt: -1, _id: -1 });
conversationSchema.index({ tenantId: 1, contextType: 1, contextId: 1, status: 1 });
conversationSchema.index({ tenantId: 1, createdBy: 1, createdAt: -1, _id: -1 });

const Conversation = mongoose.models.Conversation || mongoose.model("Conversation", conversationSchema);
export default Conversation;
