import MessageAttachment from "../models/MessageAttachment.js";
import ConversationPolicy from "../models/ConversationPolicy.js";
import MessagingAuditLog from "../models/MessagingAuditLog.js";
import { deletePrivateAttachment } from "./messagingAttachmentStorage.js";

const ORPHAN_AGE_MS = 24 * 60 * 60 * 1000;

export async function maintainMessagingAttachments({ batchSize = 50, now = new Date() } = {}) {
  let processed = 0;
  const policies = await ConversationPolicy.find({ retentionDays: { $gt: 0 } }).select("tenantId retentionDays").lean();
  for (const policy of policies) {
    const cutoff = new Date(now.getTime() - policy.retentionDays * 86400000);
    const expired = await MessageAttachment.find({
      tenantId: policy.tenantId, status: "active", createdAt: { $lte: cutoff },
      scanStatus: { $in: ["clean", "rejected"] },
    }).limit(Math.min(batchSize, 100)).lean();
    for (const item of expired) {
      const changed = await MessageAttachment.updateOne({ _id: item._id, tenantId: policy.tenantId, status: "active" }, { $set: { status: "deleted" } });
      if (!changed.modifiedCount) continue;
      await MessagingAuditLog.create({
        tenantId: item.tenantId, conversationId: item.conversationId,
        actorUserId: item.uploadedBy, actorRole: "system",
        action: "attachment.expired", newValue: String(item._id),
      });
      await deletePrivateAttachment(item.storageKey);
      processed += 1;
    }
  }

  const abandonedCutoff = new Date(now.getTime() - ORPHAN_AGE_MS);
  const abandoned = await MessageAttachment.find({
    status: "active", messageId: null, createdAt: { $lte: abandonedCutoff },
  }).limit(Math.min(batchSize, 100)).lean();
  for (const item of abandoned) {
    const changed = await MessageAttachment.updateOne({ _id: item._id, tenantId: item.tenantId, status: "active", messageId: null }, { $set: { status: "deleted" } });
    if (!changed.modifiedCount) continue;
    await MessagingAuditLog.create({
      tenantId: item.tenantId, conversationId: item.conversationId,
      actorUserId: item.uploadedBy, actorRole: "system",
      action: "attachment.expired", newValue: String(item._id),
    });
    await deletePrivateAttachment(item.storageKey);
    processed += 1;
  }

  const deleted = await MessageAttachment.find({ status: "deleted", storageDeletedAt: null }).select("_id tenantId storageKey").limit(Math.min(batchSize, 100)).lean();
  for (const item of deleted) {
    await deletePrivateAttachment(item.storageKey);
    await MessageAttachment.updateOne({ _id: item._id, tenantId: item.tenantId, status: "deleted", storageDeletedAt: null }, { $set: { storageDeletedAt: new Date() } });
  }
  return { processed, orphanCandidates: abandoned.length };
}
