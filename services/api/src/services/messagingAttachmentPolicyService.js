export const MESSAGING_ATTACHMENT_ROLES = Object.freeze([
  "school_admin", "principal", "teacher", "accountant", "librarian", "transport_manager", "parent", "student",
]);

export const MESSAGING_ATTACHMENT_CONVERSATION_TYPES = Object.freeze([
  "parent_teacher", "student_teacher", "direct", "staff_direct",
  "group", "class_group", "staff_group", "parent_group",
]);

export const DEFAULT_MESSAGING_ATTACHMENT_CONVERSATION_PERMISSIONS = Object.freeze(
  Object.fromEntries(MESSAGING_ATTACHMENT_CONVERSATION_TYPES.map((type) => [type, true])),
);

export function getMessagingAttachmentConversationPermissions(policy = {}) {
  const configured = policy.attachmentConversationTypePermissions;
  if (configured && typeof configured === "object" && !Array.isArray(configured)) {
    return Object.fromEntries(MESSAGING_ATTACHMENT_CONVERSATION_TYPES.map((type) => [type, configured[type] === true]));
  }
  // Preserve existing tenant behaviour: role permissions remain the gate until an admin explicitly configures type restrictions.
  return { ...DEFAULT_MESSAGING_ATTACHMENT_CONVERSATION_PERMISSIONS };
}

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

export function canRoleUploadMessagingAttachments(policy, role, conversationType = null) {
  if (!MESSAGING_ATTACHMENT_ROLES.includes(role)) return false;
  if (getMessagingAttachmentRolePermissions(policy)[role] !== true) return false;
  if (conversationType === null || conversationType === undefined) return true;
  if (!MESSAGING_ATTACHMENT_CONVERSATION_TYPES.includes(conversationType)) return false;
  return getMessagingAttachmentConversationPermissions(policy)[conversationType] === true;
}