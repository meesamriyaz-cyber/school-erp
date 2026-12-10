import mongoose from "mongoose";

const snapshotSchema = new mongoose.Schema({
  status: { type: String, enum: ["present", "absent", "late", "excused"], required: true },
  remarks: { type: String, trim: true, maxlength: 300, default: "" },
}, { _id: false });

const attendanceCorrectionSchema = new mongoose.Schema({
  tenantId: { type: mongoose.Schema.Types.ObjectId, ref: "Tenant", required: true, immutable: true },
  attendanceId: { type: mongoose.Schema.Types.ObjectId, ref: "Attendance", default: null, immutable: true },
  studentId: { type: mongoose.Schema.Types.ObjectId, ref: "Student", required: true, immutable: true },
  enrollmentId: { type: mongoose.Schema.Types.ObjectId, ref: "Enrollment", required: true, immutable: true },
  academicYearId: { type: mongoose.Schema.Types.ObjectId, ref: "AcademicYear", required: true, immutable: true },
  academicTermId: { type: mongoose.Schema.Types.ObjectId, ref: "AcademicTerm", default: null, immutable: true },
  classId: { type: mongoose.Schema.Types.ObjectId, ref: "SchoolClass", required: true, immutable: true },
  sectionId: { type: mongoose.Schema.Types.ObjectId, ref: "Section", default: null, immutable: true },
  date: { type: Date, required: true, immutable: true },
  action: { type: String, enum: ["create", "update"], required: true, immutable: true },
  previous: { type: snapshotSchema, default: null, immutable: true },
  proposed: { type: snapshotSchema, required: true, immutable: true },
  expectedRevision: { type: Number, required: true, min: 0, immutable: true },
  reason: { type: String, required: true, trim: true, minlength: 5, maxlength: 500, immutable: true },
  requestedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true, immutable: true },
  requestedRole: { type: String, enum: ["school_admin", "principal", "teacher"], required: true, immutable: true },
  status: { type: String, enum: ["pending", "approved", "rejected", "withdrawn"], default: "pending", required: true },
  decidedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
  decidedRole: { type: String, default: null },
  decidedAt: { type: Date, default: null },
  decisionNote: { type: String, trim: true, maxlength: 500, default: "" },
}, { timestamps: true, versionKey: false });

attendanceCorrectionSchema.index({ tenantId: 1, status: 1, date: -1, createdAt: -1 });
attendanceCorrectionSchema.index({ tenantId: 1, studentId: 1, date: 1, createdAt: -1 });
attendanceCorrectionSchema.index(
  { tenantId: 1, studentId: 1, date: 1 },
  { unique: true, partialFilterExpression: { status: "pending" }, name: "one_pending_attendance_correction_per_student_day" }
);

const immutableFields = ["tenantId", "attendanceId", "studentId", "enrollmentId", "academicYearId", "academicTermId", "classId", "sectionId", "date", "action", "previous", "proposed", "expectedRevision", "reason", "requestedBy", "requestedRole"];
attendanceCorrectionSchema.pre("findOneAndUpdate", function rejectImmutableCorrectionChanges() {
  const update = this.getUpdate() || {};
  const changed = Object.values(update).flatMap((value) => value && typeof value === "object" ? Object.keys(value) : []);
  if (changed.some((field) => immutableFields.includes(field))) throw new Error("Attendance correction request details are immutable");
});

export default mongoose.model("AttendanceCorrection", attendanceCorrectionSchema);
