import ConversationPolicy from "../models/ConversationPolicy.js";
import { MESSAGING_ATTACHMENT_ROLES, MESSAGING_ATTACHMENT_CONVERSATION_TYPES, getMessagingAttachmentRolePermissions, getMessagingAttachmentConversationPermissions, canRoleUploadMessagingAttachments } from "../services/messagingAttachmentPolicyService.js";

const fail = (res, status, message) => res.status(status).json({ success: false, message });

export async function getMessagingPolicy(req, res, next) {
  try {
    const policy = await ConversationPolicy.findOne({ tenantId: req.tenantId }).lean();
    return res.json({
      success: true,
      data: {
        messagingEnabled: policy?.messagingEnabled !== false,
        classGroupMessagingEnabled: policy?.classGroupMessagingEnabled === true,
        attachmentsEnabled: policy?.attachmentsEnabled === true,
        attachmentRolePermissions: getMessagingAttachmentRolePermissions(policy || {}),
        attachmentConversationTypePermissions: getMessagingAttachmentConversationPermissions(policy || {}),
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
      data: { canUploadAttachments: canRoleUploadMessagingAttachments(policy || {}, req.auth.role), attachmentConversationTypePermissions: getMessagingAttachmentConversationPermissions(policy || {}) },
    });
  } catch (error) {
    return next(error);
  }
}

export async function updateMessagingAttachmentPolicy(req, res, next) {
  try {
    const rolePermissions = req.body?.rolePermissions;
    const conversationTypePermissions = req.body?.conversationTypePermissions;
    const suppliedRoles = rolePermissions && typeof rolePermissions === "object" && !Array.isArray(rolePermissions)
      ? Object.keys(rolePermissions).sort() : [];
    const suppliedTypes = conversationTypePermissions && typeof conversationTypePermissions === "object" && !Array.isArray(conversationTypePermissions)
      ? Object.keys(conversationTypePermissions).sort() : [];
    const expectedRoles = [...MESSAGING_ATTACHMENT_ROLES].sort();
    const expectedTypes = [...MESSAGING_ATTACHMENT_CONVERSATION_TYPES].sort();
    if (suppliedRoles.length !== expectedRoles.length
      || suppliedRoles.some((role, index) => role !== expectedRoles[index])
      || MESSAGING_ATTACHMENT_ROLES.some((role) => typeof rolePermissions[role] !== "boolean")
      || suppliedTypes.length !== expectedTypes.length
      || suppliedTypes.some((type, index) => type !== expectedTypes[index])
      || MESSAGING_ATTACHMENT_CONVERSATION_TYPES.some((type) => typeof conversationTypePermissions[type] !== "boolean")
      || Object.keys(req.body || {}).length !== 2) {
      return fail(res, 400, "Provide boolean attachment permissions for every supported role and conversation type");
    }

    const attachmentsEnabled = Object.values(rolePermissions).some(Boolean);
    const policy = await ConversationPolicy.findOneAndUpdate(
      { tenantId: req.tenantId },
      {
        $set: {
          attachmentRolePermissions: rolePermissions,
          attachmentConversationTypePermissions: conversationTypePermissions,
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
        attachmentConversationTypePermissions: getMessagingAttachmentConversationPermissions(policy),
      },
    });
  } catch (error) {
    return next(error);
  }
}

 
export async function updateClassGroupMessagingPolicy(req, res, next) {
  try {
    if (!req.body || Object.keys(req.body).length !== 1 || typeof req.body.enabled !== "boolean") {
      return fail(res, 400, "Provide an enabled boolean");
    }
    const policy = await ConversationPolicy.findOneAndUpdate(
      { tenantId: req.tenantId },
      { $set: { classGroupMessagingEnabled: req.body.enabled, updatedBy: req.auth.userId },
        $setOnInsert: { messagingEnabled: true, studentMessagingEnabled: true, teacherStudentMessagingEnabled: true } },
      { new: true, upsert: true, runValidators: true, setDefaultsOnInsert: true },
    ).lean();
    return res.json({ success: true, data: { classGroupMessagingEnabled: policy.classGroupMessagingEnabled === true } });
  } catch (error) {
    return next(error);
  }
}
