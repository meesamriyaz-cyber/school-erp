import ConversationPolicy from "../models/ConversationPolicy.js";

const fail = (res, status, message) => res.status(status).json({ success: false, message });

export async function getMessagingPolicy(req, res, next) {
  try {
    const policy = await ConversationPolicy.findOne({ tenantId: req.tenantId }).lean();
    return res.json({
      success: true,
      data: {
        messagingEnabled: policy?.messagingEnabled !== false,
        attachmentsEnabled: policy?.attachmentsEnabled === true,
      },
    });
  } catch (error) {
    return next(error);
  }
}

export async function updateMessagingAttachmentPolicy(req, res, next) {
  try {
    if (!req.body || typeof req.body !== "object" || Array.isArray(req.body)
      || Object.keys(req.body).length !== 1
      || typeof req.body.attachmentsEnabled !== "boolean") {
      return fail(res, 400, "Provide only a boolean attachmentsEnabled setting");
    }
    const policy = await ConversationPolicy.findOneAndUpdate(
      { tenantId: req.tenantId },
      {
        $set: {
          attachmentsEnabled: req.body.attachmentsEnabled,
          // Attachments are available to every school messaging role when enabled.
          studentAttachmentsEnabled: req.body.attachmentsEnabled,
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
      },
    });
  } catch (error) {
    return next(error);
  }
}
