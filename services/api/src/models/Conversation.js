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

  // Legacy parent-teacher context. Retained until the compatibility migration is complete.
  studentId: { type: mongoose.Schema.Types.ObjectId, ref: "Student", required: true, immutable: true },
  enrollmentId: { type: mongoose.Schema.Types.ObjectId, ref: "Enrollment", required: true, immutable: true },
  guardianId: { type: mongoose.Schema.Types.ObjectId, ref: "Guardian", required: true, immutable: true },
  parentUserId: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true, immutable: true },
  teacherUserId: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true, immutable: true },
  teacherAssignmentId: { type: mongoose.Schema.Types.ObjectId, ref: "TeacherAssignment", required: true, immutable: true },

  // New unified conversation metadata. New conversation creation remains gated until
  // membership authorization and the legacy-index migration are implemented.
  type: { type: String, enum: CONVERSATION_TYPES, default: "parent_teacher", required: true },
  title: { type: String, trim: true, default: "", maxlength: 160 },
  description: { type: String, trim: true, default: "", maxlength: 1000 },
  contextType: { type: String, enum: ["none", "student", "class", "section", "academic_year", "custom"], default: "student", required: true },
  contextId: { type: mongoose.Schema.Types.ObjectId, default: null },
  academicYearId: { type: mongoose.Schema.Types.ObjectId, ref: "AcademicYear", default: null },
  memberCount: { type: Number, default: 2, min: 0 },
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

conversationSchema.index(
  { tenantId: 1, studentId: 1, guardianId: 1, teacherUserId: 1 },
  { unique: true, name: "unique_student_guardian_teacher_conversation" },
);
conversationSchema.index({ tenantId: 1, parentUserId: 1, status: 1, lastMessageAt: -1 });
conversationSchema.index({ tenantId: 1, teacherUserId: 1, status: 1, lastMessageAt: -1 });
conversationSchema.index({ tenantId: 1, status: 1, lastMessageAt: -1, _id: -1 });
conversationSchema.index({ tenantId: 1, contextType: 1, contextId: 1, status: 1 });
conversationSchema.index({ tenantId: 1, createdBy: 1, createdAt: -1, _id: -1 });

const Conversation = mongoose.models.Conversation || mongoose.model("Conversation", conversationSchema);
export default Conversation;
