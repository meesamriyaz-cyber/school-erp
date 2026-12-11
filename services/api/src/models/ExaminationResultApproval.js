import mongoose from "mongoose";

const examinationResultApprovalSchema = new mongoose.Schema({
  tenantId: { type: mongoose.Schema.Types.ObjectId, ref: "Tenant", required: true, immutable: true },
  examinationId: { type: mongoose.Schema.Types.ObjectId, ref: "Examination", required: true, immutable: true },
  examinationName: { type: String, required: true, trim: true, maxlength: 100, immutable: true },
  requestedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true, immutable: true },
  requestedRole: { type: String, enum: ["school_admin"], required: true, immutable: true },
  status: { type: String, enum: ["pending", "approved", "rejected", "cancelled"], default: "pending", required: true },
  decidedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
  decidedRole: { type: String, default: null },
  decidedAt: { type: Date, default: null },
  decisionNote: { type: String, trim: true, maxlength: 500, default: "" },
}, { timestamps: true, versionKey: false });

examinationResultApprovalSchema.index(
  { tenantId: 1, examinationId: 1 },
  { unique: true, partialFilterExpression: { status: "pending" }, name: "one_pending_result_approval_per_exam" }
);
examinationResultApprovalSchema.index({ tenantId: 1, status: 1, createdAt: -1 });

const immutableFields = ["tenantId", "examinationId", "examinationName", "requestedBy", "requestedRole"];
examinationResultApprovalSchema.pre("findOneAndUpdate", function protectApprovalRequest() {
  const update = this.getUpdate() || {};
  const changed = Object.values(update).flatMap((value) => value && typeof value === "object" ? Object.keys(value) : []);
  if (changed.some((field) => immutableFields.includes(field))) throw new Error("Approval request details are immutable");
});

export default mongoose.model("ExaminationResultApproval", examinationResultApprovalSchema);
