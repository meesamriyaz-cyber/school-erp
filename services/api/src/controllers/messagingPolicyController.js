import ConversationPolicy from "../models/ConversationPolicy.js";
import { MESSAGING_ATTACHMENT_ROLES, getMessagingAttachmentRolePermissions, canRoleUploadMessagingAttachments } from "../services/messagingAttachmentPolicyService.js";

const fail = (res, status, message) => res.status(status).json({ success: false, message });

export async function getMessagingPolicy(req, res, next) {
  try {
    const policy = await ConversationPolicy.findOne({ tenantId: req.tenantId }).lean();
    return res.json({
      success: true,
      data: {
        messagingEnabled: policy?.messagingEnabled !== false,
        attachmentsEnabled: policy?.attachmentsEnabled === true,
        attachmentRolePermissions: getMessagingAttachmentRolePermissions(policy || {}),
      },
    });
  } catch (error) {
    return next(error);
  }
}


export async function getMyMessagingAttachmentPermission(req, res, next) {
  try {
    const policy = await ConversationPolicy.findOne({ tenantId: req.tenantId }).lean();
    return res.json({
      success: true,
      data: { canUploadAttachments: canRoleUploadMessagingAttachments(policy || {}, req.auth.role) },
    });
  } catch (error) {
    return next(error);
  }
}

export async function updateMessagingAttachmentPolicy(req, res, next) {
  try {
    const rolePermissions = req.body?.rolePermissions;
    const suppliedRoles = rolePermissions && typeof rolePermissions === "object" && !Array.isArray(rolePermissions)
      ? Object.keys(rolePermissions).sort() : [];
    const expectedRoles = [...MESSAGING_ATTACHMENT_ROLES].sort();
    if (suppliedRoles.length !== expectedRoles.length
      || suppliedRoles.some((role, index) => role !== expectedRoles[index])
      || MESSAGING_ATTACHMENT_ROLES.some((role) => typeof rolePermissions[role] !== "boolean")
      || Object.keys(req.body || {}).length !== 1) {
      return fail(res, 400, "Provide a boolean attachment permission for every supported messaging role");
    }

    const attachmentsEnabled = Object.values(rolePermissions).some(Boolean);
    const policy = await ConversationPolicy.findOneAndUpdate(
      { tenantId: req.tenantId },
      {
        $set: {
          attachmentRolePermissions: rolePermissions,
          attachmentsEnabled,
          studentAttachmentsEnabled: rolePermissions.student,
          updatedBy: req.auth.userId,
        },
        $setOnInsert: {
          messagingEnabled: true,
          studentMessagingEnabled: true,
          teacherStudentMessagingEnabled: true,
        },
      },
      { new: true, upsert: true, runValidators: true, setDefaultsOnInsert: true },
    ).lean();
    return res.json({
      success: true,
      data: {
        messagingEnabled: policy.messagingEnabled !== false,
        attachmentsEnabled: policy.attachmentsEnabled === true,
        attachmentRolePermissions: getMessagingAttachmentRolePermissions(policy),
      },
    });
  } catch (error) {
    return next(error);
  }
}
