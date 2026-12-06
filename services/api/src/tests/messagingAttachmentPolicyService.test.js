import { describe, expect, it } from "vitest";
import {
  MESSAGING_ATTACHMENT_ROLES,
  MESSAGING_ATTACHMENT_CONVERSATION_TYPES,
  getMessagingAttachmentConversationPermissions,
  getMessagingAttachmentRolePermissions,
  canRoleUploadMessagingAttachments,
} from "../services/messagingAttachmentPolicyService.js";

describe("role-wise messaging attachment policy", () => {
  it("fails closed for every role when no attachment policy has been configured", () => {
    const permissions = getMessagingAttachmentRolePermissions({});
    expect(Object.keys(permissions).sort()).toEqual([...MESSAGING_ATTACHMENT_ROLES].sort());
    expect(Object.values(permissions).every((allowed) => allowed === false)).toBe(true);
  });

  it("uses the configured role matrix as the authoritative upload policy", () => {
    const policy = {
      attachmentsEnabled: true,
      attachmentRolePermissions: {
        school_admin: true,
        principal: true,
        teacher: true,
        accountant: false,
        librarian: false,
        transport_manager: false,
        parent: false,
        student: false,
      },
    };
    expect(canRoleUploadMessagingAttachments(policy, "teacher")).toBe(true);
    expect(canRoleUploadMessagingAttachments(policy, "principal")).toBe(true);
    expect(canRoleUploadMessagingAttachments(policy, "parent")).toBe(false);
    expect(canRoleUploadMessagingAttachments(policy, "student")).toBe(false);
    expect(canRoleUploadMessagingAttachments(policy, "platform_admin")).toBe(false);
  });

  it("requires both role and conversation-type permission when a type matrix is configured", () => {
    const policy = {
      attachmentRolePermissions: Object.fromEntries(MESSAGING_ATTACHMENT_ROLES.map((role) => [role, role === "teacher"])),
      attachmentConversationTypePermissions: Object.fromEntries(MESSAGING_ATTACHMENT_CONVERSATION_TYPES.map((type) => [type, type === "staff_direct"])),
    };
    expect(canRoleUploadMessagingAttachments(policy, "teacher", "staff_direct")).toBe(true);
    expect(canRoleUploadMessagingAttachments(policy, "teacher", "parent_teacher")).toBe(false);
    expect(canRoleUploadMessagingAttachments(policy, "parent", "staff_direct")).toBe(false);
    expect(canRoleUploadMessagingAttachments(policy, "teacher", "unknown_type")).toBe(false);
  });

  it("preserves existing role-only settings until an administrator configures conversation types", () => {
    const policy = { attachmentsEnabled: true, studentAttachmentsEnabled: false };
    expect(getMessagingAttachmentConversationPermissions(policy)).toEqual(
      Object.fromEntries(MESSAGING_ATTACHMENT_CONVERSATION_TYPES.map((type) => [type, true])),
    );
    expect(canRoleUploadMessagingAttachments(policy, "teacher", "staff_direct")).toBe(true);
    expect(canRoleUploadMessagingAttachments(policy, "student", "staff_direct")).toBe(false);
  });

  it("preserves existing tenant settings until the administrator saves a role matrix", () => {
    const legacyPolicy = {
      attachmentsEnabled: true,
      studentAttachmentsEnabled: false,
    };
    expect(canRoleUploadMessagingAttachments(legacyPolicy, "teacher")).toBe(true);
    expect(canRoleUploadMessagingAttachments(legacyPolicy, "parent")).toBe(true);
    expect(canRoleUploadMessagingAttachments(legacyPolicy, "student")).toBe(false);
  });

  it("does not let the legacy global flag override an explicitly configured role matrix", () => {
    const policy = {
      attachmentsEnabled: true,
      studentAttachmentsEnabled: true,
      attachmentRolePermissions: {
        school_admin: false,
        principal: false,
        teacher: false,
        accountant: false,
        librarian: false,
        transport_manager: false,
        parent: false,
        student: false,
      },
    };
    expect(MESSAGING_ATTACHMENT_ROLES.every((role) => !canRoleUploadMessagingAttachments(policy, role))).toBe(true);
  });
});
