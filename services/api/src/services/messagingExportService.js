import { randomUUID } from "node:crypto";
import mongoose from "mongoose";
import Conversation from "../models/Conversation.js";
import ConversationExport from "../models/ConversationExport.js";
import Message from "../models/Message.js";
import MessageAttachment from "../models/MessageAttachment.js";
import MessagingAuditLog from "../models/MessagingAuditLog.js";
import { authorizeConversationMember } from "./messagingAuthorizationService.js";
import {
  createExportStorageKeys, writePrivateExport, finalizePrivateExport, deletePrivateExport,
} from "./messagingExportStorage.js";

export const EXPORT_MAX_RANGE_DAYS = 90;
export const EXPORT_MAX_MESSAGES = 50000;
export const EXPORT_TTL_MS = 24 * 60 * 60 * 1000;
const STALE_PROCESSING_MS = 5 * 60 * 1000;

const fail = (code, message) => Object.assign(new Error(message), { code });

export function validateExportRange(rangeStart, rangeEnd) {
  const start = new Date(rangeStart);
  const end = new Date(rangeEnd);
  if (!rangeStart || !rangeEnd || Number.isNaN(start.getTime()) || Number.isNaN(end.getTime())
    || start >= end || end.getTime() - start.getTime() > EXPORT_MAX_RANGE_DAYS * 86400000) {
    throw fail("EXPORT_INVALID_RANGE", "Choose a valid date range of no more than 90 days");
  }
  return { start, end };
}

export async function requestConversationExport({ tenantId, userId, role, conversationId, rangeStart, rangeEnd }) {
  if (!mongoose.isValidObjectId(tenantId) || !mongoose.isValidObjectId(userId)
    || !mongoose.isValidObjectId(conversationId)) throw fail("EXPORT_INVALID_ID", "Invalid export identity");
  const { start, end } = validateExportRange(rangeStart, rangeEnd);
  const conversation = await Conversation.findOne({ _id: conversationId, tenantId }).lean();
  if (!conversation || !await authorizeConversationMember({
    tenantId, userId, role, conversation, allowClosed: true,
  })) throw fail("EXPORT_NOT_FOUND", "Conversation not found");
  const session = await mongoose.startSession();
  let created;
  try {
    await session.withTransaction(async () => {
      [created] = await ConversationExport.create([{
        tenantId, conversationId, requestedBy: userId, requestedByRole: role,
        rangeStart: start, rangeEnd: end, expiresAt: new Date(Date.now() + EXPORT_TTL_MS),
      }], { session });
      await MessagingAuditLog.create([{
        tenantId, conversationId, actorUserId: userId, actorRole: role,
        action: "export.requested", newValue: String(created._id),
      }], { session });
    });
  } finally { await session.endSession(); }
  return created;
}

async function writeExportRecords(job, token) {
  const filter = {
    tenantId: job.tenantId, conversationId: job.conversationId,
    createdAt: { $gte: job.rangeStart, $lt: job.rangeEnd },
    status: { $in: ["active", "edited", "deleted"] },
  };
  const count = await Message.countDocuments(filter);
  if (count > EXPORT_MAX_MESSAGES) throw fail("EXPORT_TOO_LARGE", "Export exceeds the 50,000 message limit; narrow the date range");
  const keys = createExportStorageKeys(job.tenantId, job._id, token);
  await writePrivateExport(keys.temporary, async (write) => {
    await write(JSON.stringify({ format: "school-erp-conversation-export", version: 1, rangeStart: job.rangeStart, rangeEnd: job.rangeEnd }) + "\n");
    const cursor = Message.find(filter)
      .select("_id senderUserId senderRole body messageType attachmentIds replyToMessageId status editedAt deletedAt createdAt")
      .sort({ createdAt: 1, _id: 1 }).lean().cursor({ batchSize: 100 });
    let written = 0;
    try {
      for await (const message of cursor) {
        const current = await ConversationExport.findOne({
          _id: job._id, tenantId: job.tenantId, status: "processing", processingToken: token,
        }).select("_id").lean();
        if (!current) throw fail("EXPORT_LEASE_LOST", "Export processing lease was lost");
        const attachments = message.attachmentIds?.length
          ? await MessageAttachment.find({
            _id: { $in: message.attachmentIds }, tenantId: job.tenantId,
            conversationId: job.conversationId, status: "active", scanStatus: "clean",
          }).select("_id originalName mimeType sizeBytes checksum").lean()
          : [];
        await write(JSON.stringify({
          message: {
            id: String(message._id), senderUserId: String(message.senderUserId),
            senderRole: message.senderRole, body: message.status === "deleted" ? "" : message.body,
            messageType: message.messageType, replyToMessageId: message.replyToMessageId ? String(message.replyToMessageId) : null,
            status: message.status, editedAt: message.editedAt, deletedAt: message.deletedAt, createdAt: message.createdAt,
          },
          attachments: attachments.map((item) => ({
            id: String(item._id), originalName: item.originalName, mimeType: item.mimeType,
            sizeBytes: item.sizeBytes, checksum: item.checksum,
          })),
        }) + "\n");
        written += 1;
      }
    } finally { await cursor.close(); }
    if (written !== count) throw fail("EXPORT_SOURCE_CHANGED", "Conversation messages changed during export; retry the export");
  });
  const lease = await ConversationExport.findOne({
    _id: job._id, tenantId: job.tenantId, status: "processing", processingToken: token,
  }).select("_id").lean();
  if (!lease) throw fail("EXPORT_LEASE_LOST", "Export processing lease was lost");
  await finalizePrivateExport(keys.temporary, keys.final);
  return { storageKey: keys.final, recordCount: count };
}

export async function processConversationExportQueue({ limit = 2 } = {}) {
  const now = new Date();
  const stale = new Date(now.getTime() - STALE_PROCESSING_MS);
  const expired = await ConversationExport.find({
    status: "completed", expiresAt: { $lte: now },
  }).select("+storageKey").sort({ expiresAt: 1 }).limit(20).lean();
  for (const job of expired) {
    if (job.storageKey) await deletePrivateExport(job.storageKey);
    const updated = await ConversationExport.updateOne({
      _id: job._id, tenantId: job.tenantId, status: "completed", expiresAt: { $lte: now },
    }, { $set: { status: "expired", storageKey: null } });
    if (updated.modifiedCount) await MessagingAuditLog.create({
      tenantId: job.tenantId, conversationId: job.conversationId,
      actorUserId: job.requestedBy, actorRole: "system",
      action: "export.expired", newValue: String(job._id),
    });
  }

  let processed = 0;
  for (let i = 0; i < Math.min(Math.max(limit, 1), 5); i += 1) {
    const token = randomUUID();
    const job = await ConversationExport.findOneAndUpdate({
      $or: [
        { status: "pending" },
        { status: "processing", processingStartedAt: { $lte: stale } },
      ],
    }, { $set: { status: "processing", processingStartedAt: now, processingToken: token, lastErrorCode: null } }, {
      new: true, sort: { createdAt: 1 },
    }).select("+processingToken").lean();
    if (!job) break;
    try {
      const result = await writeExportRecords(job, token);
      const session = await mongoose.startSession();
      try {
        await session.withTransaction(async () => {
          const updated = await ConversationExport.updateOne({
            _id: job._id, tenantId: job.tenantId, status: "processing", processingToken: token,
          }, { $set: {
            status: "completed", storageKey: result.storageKey, recordCount: result.recordCount,
            generatedAt: new Date(), expiresAt: new Date(Date.now() + EXPORT_TTL_MS), processingStartedAt: null, processingToken: null,
          } }, { session });
          if (!updated.modifiedCount) throw fail("EXPORT_LEASE_LOST", "Export processing lease was lost");
          await MessagingAuditLog.create([{
            tenantId: job.tenantId, conversationId: job.conversationId,
            actorUserId: job.requestedBy, actorRole: "system",
            action: "export.generated", newValue: String(job._id),
          }], { session });
        });
      } finally { await session.endSession(); }
      processed += 1;
    } catch (error) {
      const keys = createExportStorageKeys(job.tenantId, job._id, token);
      await deletePrivateExport(keys.temporary).catch(() => {});
      await deletePrivateExport(keys.final).catch(() => {});
      await ConversationExport.updateOne({
        _id: job._id, tenantId: job.tenantId, status: "processing", processingToken: token,
      }, { $set: {
        status: "failed", processingStartedAt: null, processingToken: null,
        lastErrorCode: String(error.code || "EXPORT_GENERATION_FAILED").slice(0, 80),
      } });
    }
  }
  return { processed };
}

export async function recordConversationExportDownload({ job, actor }) {
  await MessagingAuditLog.create({
    tenantId: job.tenantId, conversationId: job.conversationId,
    actorUserId: actor.userId, actorRole: actor.role,
    action: "export.downloaded", newValue: String(job._id),
  });
}
