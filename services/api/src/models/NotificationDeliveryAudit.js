import mongoose from "mongoose";

const schema = new mongoose.Schema({
  tenantId: { type: mongoose.Schema.Types.ObjectId, ref: "Tenant", required: true, immutable: true },
  notificationId: { type: mongoose.Schema.Types.ObjectId, ref: "Notification", required: true, immutable: true },
  actorUserId: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true, immutable: true },
  actorRole: { type: String, required: true, immutable: true, maxlength: 40 },
  action: { type: String, enum: ["retry_requested"], required: true, immutable: true },
  previousAttempts: { type: Number, required: true, immutable: true },
}, { timestamps: { createdAt: true, updatedAt: false }, versionKey: false, strict: "throw" });

const NotificationDeliveryAudit = mongoose.models.NotificationDeliveryAudit
  || mongoose.model("NotificationDeliveryAudit", schema);
export default NotificationDeliveryAudit;
