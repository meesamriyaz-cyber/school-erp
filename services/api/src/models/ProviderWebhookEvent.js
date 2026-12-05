import mongoose from "mongoose";

const providerWebhookEventSchema = new mongoose.Schema({
  provider: { type: String, enum: ["twilio", "resend"], required: true, immutable: true },
  eventId: { type: String, required: true, immutable: true, maxlength: 180 },
  providerMessageId: { type: String, default: null, immutable: true, maxlength: 160 },
  eventType: { type: String, required: true, immutable: true, maxlength: 80 },
  occurredAt: { type: Date, required: true, immutable: true },
  outcome: { type: String, enum: ["applied", "ignored"], required: true, immutable: true },
  tenantId: { type: mongoose.Schema.Types.ObjectId, ref: "Tenant", default: null, immutable: true },
  resourceType: { type: String, enum: ["Notification", "GuardianCommunication", "Guardian"], default: null, immutable: true },
  resourceId: { type: mongoose.Schema.Types.ObjectId, default: null, immutable: true },
}, { timestamps: { createdAt: true, updatedAt: false }, versionKey: false, strict: "throw" });

providerWebhookEventSchema.index({ provider: 1, eventId: 1 }, { unique: true, name: "unique_provider_webhook_event" });
providerWebhookEventSchema.index({ provider: 1, providerMessageId: 1, occurredAt: -1 });

const ProviderWebhookEvent = mongoose.models.ProviderWebhookEvent
  || mongoose.model("ProviderWebhookEvent", providerWebhookEventSchema);
export default ProviderWebhookEvent;
