import mongoose from "mongoose";

const attendanceCorrectionAuditSchema = new mongoose.Schema({
  tenantId: { type: mongoose.Schema.Types.ObjectId, ref: "Tenant", required: true, immutable: true },
  correctionId: { type: mongoose.Schema.Types.ObjectId, ref: "AttendanceCorrection", required: true, immutable: true },
  attendanceId: { type: mongoose.Schema.Types.ObjectId, ref: "Attendance", default: null, immutable: true },
  studentId: { type: mongoose.Schema.Types.ObjectId, ref: "Student", required: true, immutable: true },
  action: { type: String, enum: ["requested", "approved", "rejected", "withdrawn"], required: true, immutable: true },
  previous: { status: { type: String, default: null, immutable: true }, remarks: { type: String, default: "", immutable: true } },
  current: { status: { type: String, default: null, immutable: true }, remarks: { type: String, default: "", immutable: true } },
  actorId: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true, immutable: true },
  actorRole: { type: String, required: true, immutable: true },
  note: { type: String, trim: true, maxlength: 500, default: "", immutable: true },
}, { timestamps: { createdAt: true, updatedAt: false }, versionKey: false });
attendanceCorrectionAuditSchema.index({ tenantId: 1, correctionId: 1, createdAt: 1 });
attendanceCorrectionAuditSchema.pre("save", function rejectAuditResave() {
  if (!this.isNew) throw new Error("Attendance correction audit records are immutable");
});
const immutableOperation = function rejectAuditMutation() { throw new Error("Attendance correction audit records are immutable"); };
for (const hook of ["updateOne", "updateMany", "findOneAndUpdate", "deleteOne", "deleteMany", "findOneAndDelete", "replaceOne"]) attendanceCorrectionAuditSchema.pre(hook, immutableOperation);
export default mongoose.model("AttendanceCorrectionAudit", attendanceCorrectionAuditSchema);
