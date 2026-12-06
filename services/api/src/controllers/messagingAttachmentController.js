import mongoose from "mongoose";
import MessageAttachment from "../models/MessageAttachment.js";
import MessagingAuditLog from "../models/MessagingAuditLog.js";
import Conversation from "../models/Conversation.js";
import Message from "../models/Message.js";
import { authorizeConversationMember, getConversationPolicy } from "../services/messagingAuthorizationService.js";
import { assertTenantMessagingPolicy } from "../services/messagingPolicyService.js";
import { createOpaqueStorageKey, storePrivateAttachment, readPrivateAttachment, deletePrivateAttachment } from "../services/messagingAttachmentStorage.js";
import { inspectAttachment, removeUnlinkedAttachment } from "../services/messagingAttachmentService.js";
import { canRoleUploadMessagingAttachments } from "../services/messagingAttachmentPolicyService.js";
import { getBackgroundWorkerHealth } from "../services/workerHealth.js";
const fail = (res, status, message) => res.status(status).json({ success: false, message });
const actor = (req) => ({ tenantId: req.tenantId, userId: req.auth.userId, role: req.auth.role });
async function authorizedConversation(req, write = false, requireUploadPermission = false) {
  if (!mongoose.isValidObjectId(req.params.conversationId)) return null;
  const conversation = await Conversation.findOne({ _id: req.params.conversationId, tenantId: req.tenantId, ...(write ? { status: "open" } : {}) }).lean();
  if (!conversation || !await authorizeConversationMember({ ...actor(req), conversation, allowClosed: !write })) return null;
  if (write) await assertTenantMessagingPolicy({ tenantId: req.tenantId, action: "send", actorRole: req.auth.role, conversation });
  if (requireUploadPermission) {
    const policy = await getConversationPolicy(req.tenantId);
    if (!canRoleUploadMessagingAttachments(policy || {}, req.auth.role, conversation.type)) {
      const error = new Error("Your role is not permitted to upload attachments by school policy");
      error.statusCode = 403;
      throw error;
    }
  }
  return conversation;
}
export async function uploadMessagingAttachment(req, res, next) {
  let key;
  try {
    const conversation = await authorizedConversation(req, true, true);
    if (!conversation) return fail(res, 404, "Conversation not found");
    if (!Buffer.isBuffer(req.body)) return fail(res, 400, "Send a binary application/octet-stream body");
    const mimeType = inspectAttachment(req.body, req.headers["x-file-mime"] || "application/octet-stream");
    key = createOpaqueStorageKey(req.tenantId);
    const checksum = await storePrivateAttachment(key, req.body);
    const name = String(req.headers["x-file-name"] || "attachment").normalize("NFKC").replace(/[\\/\\0-\\x1f\\x7f]/g, "_").replace(/\.\./g, "_").slice(0, 180);
    const session = await mongoose.startSession();
    let attachment;
    try {
      await session.withTransaction(async () => {
        [attachment] = await MessageAttachment.create([{ tenantId: req.tenantId, conversationId: conversation._id, uploadedBy: req.auth.userId, storageKey: key, originalName: name || "attachment", mimeType, sizeBytes: req.body.length, checksum, scanStatus: "pending", status: "active" }], { session });
        await MessagingAuditLog.create([{ tenantId: req.tenantId, conversationId: conversation._id, actorUserId: req.auth.userId, actorRole: req.auth.role, action: "attachment.uploaded", newValue: String(attachment._id) }], { session });
      });
    } finally { await session.endSession(); }
    return res.status(202).json({ success: true, data: { id: attachment._id, originalName: attachment.originalName, mimeType, sizeBytes: attachment.sizeBytes, scanStatus: "pending" } });
  } catch (error) {
    if (key) await deletePrivateAttachment(key).catch(() => {});
    if (error.code?.startsWith("ATTACHMENT_")) return fail(res, 400, error.message);
    if (error.statusCode) return fail(res, error.statusCode, error.message);
    return next(error);
  }
}
export async function downloadMessagingAttachment(req, res, next) {
  try {
    if (!mongoose.isValidObjectId(req.params.conversationId) || !mongoose.isValidObjectId(req.params.attachmentId)) return fail(res, 400, "Invalid attachment ID");
    const conversation = await authorizedConversation(req, false);
    if (!conversation) return fail(res, 404, "Attachment not found");
    const item = await MessageAttachment.findOne({ _id: req.params.attachmentId, tenantId: req.tenantId, conversationId: conversation._id, status: "active", scanStatus: "clean" }).lean();
    if (!item) return fail(res, 404, "Attachment not found");
    if (!item.messageId && String(item.uploadedBy) !== String(req.auth.userId)) {
      return fail(res, 404, "Attachment not found");
    }
    if (item.messageId) {
      const message = await Message.findOne({ _id: item.messageId, tenantId: req.tenantId, conversationId: conversation._id, status: { $in: ["active", "edited"] } }).select("_id").lean();
      if (!message) return fail(res, 404, "Attachment not found");
    }
    const bytes = await readPrivateAttachment(item.storageKey);
    await MessagingAuditLog.create({ tenantId: req.tenantId, conversationId: conversation._id, actorUserId: req.auth.userId, actorRole: req.auth.role, action: "attachment.downloaded", newValue: String(item._id) });
    res.set({ "Content-Type": item.mimeType, "Content-Length": String(bytes.length), "Content-Disposition": "attachment; filename=\"attachment-" + item._id + "\"", "X-Content-Type-Options": "nosniff", "Cache-Control": "private, no-store" });
    return res.status(200).send(bytes);
  } catch (error) { if (error.statusCode) return fail(res, error.statusCode, error.message); return next(error); }
}
export async function deleteMessagingAttachment(req, res, next) {
  try {
    if (!mongoose.isValidObjectId(req.params.conversationId) || !mongoose.isValidObjectId(req.params.attachmentId)) return fail(res, 400, "Invalid attachment ID");
    const conversation = await authorizedConversation(req, true);
    if (!conversation) return fail(res, 404, "Attachment not found");
    const item = await MessageAttachment.findOne({ _id: req.params.attachmentId, tenantId: req.tenantId, conversationId: conversation._id, uploadedBy: req.auth.userId, messageId: null, status: "active" }).lean();
    if (!item) return fail(res, 404, "Attachment not found");
    await removeUnlinkedAttachment({ attachment: item, actor: actor(req) });
    return res.json({ success: true });
  } catch (error) { if (error.statusCode) return fail(res, error.statusCode, error.message); return next(error); }
}

export async function getMessagingAttachmentStatus(req, res, next) {
  try {
    if (!mongoose.isValidObjectId(req.params.conversationId) || !mongoose.isValidObjectId(req.params.attachmentId)) return fail(res, 400, "Invalid attachment ID");
    const conversation = await authorizedConversation(req, false);
    if (!conversation) return fail(res, 404, "Attachment not found");
    const item = await MessageAttachment.findOne({
      _id: req.params.attachmentId, tenantId: req.tenantId,
      conversationId: conversation._id, uploadedBy: req.auth.userId,
      messageId: null, status: { $in: ["active", "quarantined"] },
    }).select("_id originalName mimeType sizeBytes scanStatus status").lean();
    if (!item) return fail(res, 404, "Attachment not found");
    return res.json({ success: true, data: {
      id: item._id, originalName: item.originalName, mimeType: item.mimeType,
      sizeBytes: item.sizeBytes, scanStatus: item.scanStatus, status: item.status,
    } });
  } catch (error) { if (error.statusCode) return fail(res, error.statusCode, error.message); return next(error); }
}

export async function getMessagingAttachmentScannerStatus(req, res) {
  const worker = getBackgroundWorkerHealth().workers.attachmentScan;
  const available = worker?.status === "healthy" || worker?.status === "running";
  return res.json({ success: true, data: { available, status: available ? "available" : "unavailable" } });
}
