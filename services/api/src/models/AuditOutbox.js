import mongoose from "mongoose";
import { AUDIT_ACTIONS } from "./AuditLog.js";

const auditOutboxSchema = new mongoose.Schema(
  {
    event: {
      type: mongoose.Schema.Types.Mixed,
      required: true,
    },
    status: {
      type: String,
      enum: ["pending", "processing", "delivered", "failed"],
      default: "pending",
      index: true,
    },
    attempts: {
      type: Number,
      default: 0,
      min: 0,
    },
    nextAttemptAt: {
      type: Date,
      default: Date.now,
      index: true,
    },
    processingStartedAt: {
      type: Date,
      default: null,
    },
    processingToken: {
      type: String,
      default: null,
      select: false,
    },
    lastError: {
      type: String,
      default: null,
      maxlength: 200,
    },
    deliveredAt: {
      type: Date,
      default: null,
    },
    manualRetryCount: {
      type: Number,
      default: 0,
      min: 0,
    },
    lastManualRetryAt: {
      type: Date,
      default: null,
    },
    lastManualRetryBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      default: null,
    },
  },
  {
    timestamps: true,
    versionKey: false,
    strict: "throw",
  },
);

const USER_AUDIT_ACTIONS = new Set([
  "USER_CREATED", "USER_PROFILE_UPDATED", "USER_STATUS_CHANGED", "USER_ROLE_CHANGED",
]);
const SCHOOL_AUDIT_ACTIONS = new Set(["SCHOOL_CREATED", "SCHOOL_STATUS_CHANGED", "SCHOOL_BRANDING_UPDATED"]);
const AUDITABLE_ROLES = new Set([
  "platform_admin", "school_admin", "principal", "teacher", "accountant",
  "librarian", "transport_manager", "student", "parent",
]);
const AUDITABLE_STATUSES = new Set(["pending", "active", "suspended"]);
const AUDITABLE_USER_FIELDS = new Set([
  "firstName", "lastName", "email", "phone", "role", "status",
]);
const AUDITABLE_SCHOOL_FIELDS = new Set([
  "name", "slug", "contactEmail", "timezone", "suspensionReason", "status", "branding.logoUrl", "branding.loginHeroUrl", "branding.campusPhotoUrls", "branding.primaryColor", "branding.secondaryColor", "branding.accentColor", "branding.backgroundColor", "branding.surfaceColor", "branding.textColor", "branding.tagline", "login.welcomeTitle", "login.welcomeMessage", "login.layout", "login.showSchoolLogo", "login.showTagline",
]);
const EVENT_KEYS = new Set([
  "eventId", "actorUserId", "actorRole", "tenantId", "targetUserId",
  "targetTenantId", "action", "changedFields", "previousValue", "newValue",
]);

const isObjectIdOrNull = (value) =>
  value == null || mongoose.isObjectIdOrHexString(value);

function getAuditEventValidationError(event) {
  if (!event || typeof event !== "object" || Array.isArray(event)) return "event must be an object";
  const unknownKeys = Object.keys(event).filter((key) => !EVENT_KEYS.has(key));
  if (unknownKeys.length) return `unsupported event key(s): ${unknownKeys.join(", ")}`;
  if (!mongoose.isObjectIdOrHexString(event.eventId)) return "eventId must be an ObjectId";
  if (!mongoose.isObjectIdOrHexString(event.actorUserId)) return "actorUserId must be an ObjectId";
  if (!AUDITABLE_ROLES.has(event.actorRole)) return "actorRole is not an allowed role";
  if (!isObjectIdOrNull(event.tenantId)) return "tenantId must be an ObjectId or null";
  if (!isObjectIdOrNull(event.targetUserId)) return "targetUserId must be an ObjectId or null";
  if (!isObjectIdOrNull(event.targetTenantId)) return "targetTenantId must be an ObjectId or null";

  const isUserEvent = USER_AUDIT_ACTIONS.has(event.action);
  const isSchoolEvent = SCHOOL_AUDIT_ACTIONS.has(event.action);
  if (!isUserEvent && !isSchoolEvent) return `unsupported action: ${String(event.action)}`;
  if (isUserEvent && (!event.targetUserId || !event.targetTenantId)) return "user events require targetUserId and targetTenantId";
  if (isSchoolEvent && (!event.targetTenantId || event.targetUserId)) return "school events require targetTenantId and must not include targetUserId";

  const allowedFields = isSchoolEvent ? AUDITABLE_SCHOOL_FIELDS : AUDITABLE_USER_FIELDS;
  if (!Array.isArray(event.changedFields)) return "changedFields must be an array";
  const unsupportedFields = event.changedFields.filter((field) => typeof field !== "string" || !allowedFields.has(field));
  if (unsupportedFields.length) return `unsupported changed field(s): ${unsupportedFields.map(String).join(", ")}`;

  const validValue = (value) => value == null || (
    typeof value === "string" && (
      (event.action === "USER_ROLE_CHANGED" && AUDITABLE_ROLES.has(value)) ||
      ((event.action === "USER_STATUS_CHANGED" || event.action === "SCHOOL_STATUS_CHANGED") && AUDITABLE_STATUSES.has(value)) ||
      ((event.action === "USER_CREATED" || event.action === "SCHOOL_CREATED") && value === "pending")
    )
  );
  if (!validValue(event.previousValue)) return "previousValue is not allowed for this action";
  if (!validValue(event.newValue)) return "newValue is not allowed for this action";
  return null;
}

function isSafeAuditEvent(event) {
  return getAuditEventValidationError(event) === null;
}

auditOutboxSchema.path("event").validate({
  validator: isSafeAuditEvent,
  message: (props) => getAuditEventValidationError(props.value) || "Audit outbox event is invalid",
});

auditOutboxSchema.index({ status: 1, nextAttemptAt: 1, createdAt: 1 });
auditOutboxSchema.index({ status: 1, processingStartedAt: 1, createdAt: 1 });

const AuditOutbox = mongoose.model("AuditOutbox", auditOutboxSchema);

export default AuditOutbox;
