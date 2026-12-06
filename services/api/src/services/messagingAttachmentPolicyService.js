export const MESSAGING_ATTACHMENT_ROLES = Object.freeze([
  "school_admin", "principal", "teacher", "accountant", "librarian", "transport_manager", "parent", "student",
]);

export const DEFAULT_MESSAGING_ATTACHMENT_ROLE_PERMISSIONS = Object.freeze(
  Object.fromEntries(MESSAGING_ATTACHMENT_ROLES.map((role) => [role, false])),
);

// New role permissions are authoritative. Older tenant policies are read compatibly.
export function getMessagingAttachmentRolePermissions(policy = {}) {
  const configured = policy.attachmentRolePermissions;
  if (configured && typeof configured === "object" && !Array.isArray(configured)) {
    return Object.fromEntries(MESSAGING_ATTACHMENT_ROLES.map((role) => [role, configured[role] === true]));
  }
  const legacyEnabled = policy.attachmentsEnabled === true;
  return Object.fromEntries(MESSAGING_ATTACHMENT_ROLES.map((role) => [
    role, legacyEnabled && (role !== "student" || policy.studentAttachmentsEnabled === true),
  ]));
}

export function canRoleUploadMessagingAttachments(policy, role) {
  if (!MESSAGING_ATTACHMENT_ROLES.includes(role)) return false;
  return getMessagingAttachmentRolePermissions(policy)[role] === true;
}