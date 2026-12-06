import MessageAttachment from "../models/MessageAttachment.js";
import MessagingAuditLog from "../models/MessagingAuditLog.js";
import { readPrivateAttachment, deletePrivateAttachment } from "./messagingAttachmentStorage.js";
import { scanBufferWithClamAV } from "./messagingAttachmentScanner.js";
const MAX_BYTES = 10 * 1024 * 1024;
const ALLOWED = new Set(["application/pdf", "image/jpeg", "image/png"]);
export function inspectAttachment(buffer, claimedMime = "application/octet-stream") {
  if (!Buffer.isBuffer(buffer) || buffer.length < 1 || buffer.length > MAX_BYTES) throw Object.assign(new Error("Attachment must be between 1 byte and 10 MB"), { code: "ATTACHMENT_INVALID_SIZE" });
  let mime;
  if (buffer.subarray(0, 5).toString("ascii") === "%PDF-") mime = "application/pdf";
  else if (buffer.length >= 8 && buffer.subarray(0, 8).equals(Buffer.from([137,80,78,71,13,10,26,10]))) mime = "image/png";
  else if (buffer.length >= 3 && buffer[0] === 255 && buffer[1] === 216 && buffer[2] === 255) mime = "image/jpeg";
  if (!ALLOWED.has(mime) || (claimedMime !== mime && claimedMime !== "application/octet-stream")) throw Object.assign(new Error("Only valid PDF, JPEG and PNG files are accepted"), { code: "ATTACHMENT_UNSUPPORTED_TYPE" });
  return mime;
}
export async function processPendingAttachmentScans({ batchSize = 10 } = {}) {
  const stale = new Date(Date.now() - 60000);
  const rows = await MessageAttachment.find({ status: "active", messageId: null, $or: [{ scanStatus: "pending" }, { scanStatus: "scanning", scanningAt: { $lte: stale } }] }).sort({ createdAt: 1 }).limit(Math.min(Math.max(batchSize, 1), 25)).lean();
  let processed = 0;
  let failed = 0;
  for (const row of rows) {
    const claim = await MessageAttachment.updateOne({ _id: row._id, tenantId: row.tenantId, status: "active", $or: [{ scanStatus: "pending" }, { scanStatus: "scanning", scanningAt: { $lte: stale } }] }, { $set: { scanStatus: "scanning", scanningAt: new Date() } });
    if (!claim.modifiedCount) continue;
    try {
      const scan = await scanBufferWithClamAV(await readPrivateAttachment(row.storageKey));
      if (!scan || typeof scan.clean !== "boolean") throw new Error("ClamAV returned an invalid scan result");
      const session = await (await import("mongoose")).default.startSession();
      try {
        await session.withTransaction(async () => {
          const updated = await MessageAttachment.updateOne({ _id: row._id, tenantId: row.tenantId, scanStatus: "scanning" }, { $set: { scanStatus: scan.clean ? "clean" : "rejected", status: scan.clean ? "active" : "quarantined", scanningAt: null } }, { session });
          if (!updated.modifiedCount) return;
          await MessagingAuditLog.create([{ tenantId: row.tenantId, conversationId: row.conversationId, actorUserId: row.uploadedBy, actorRole: "system", action: "attachment.scanned", newValue: scan.clean ? "clean" : "rejected" }], { session });
        });
      } finally { await session.endSession(); }
      processed += 1;
    } catch (error) {
      failed += 1;
      await MessageAttachment.updateOne({ _id: row._id, tenantId: row.tenantId, scanStatus: "scanning" }, { $set: { scanStatus: "pending", scanningAt: null } }).catch((resetError) => {
        console.error("Unable to reset failed attachment scan:", resetError.message);
      });
      console.error("Attachment scan failed; item remains pending:", error.message);
    }
  }
  return { processed, failed };
}
export async function removeUnlinkedAttachment({ attachment, actor }) {
  const session = await (await import("mongoose")).default.startSession();
  try {
    await session.withTransaction(async () => {
      const result = await MessageAttachment.updateOne({ _id: attachment._id, tenantId: actor.tenantId, status: "active", messageId: null }, { $set: { status: "deleted" } }, { session });
      if (!result.modifiedCount) throw new Error("Attachment is no longer deletable");
      await MessagingAuditLog.create([{ tenantId: actor.tenantId, conversationId: attachment.conversationId, actorUserId: actor.userId, actorRole: actor.role, action: "attachment.deleted", newValue: String(attachment._id) }], { session });
    });
  } finally { await session.endSession(); }
  await deletePrivateAttachment(attachment.storageKey);
  await MessageAttachment.updateOne({ _id: attachment._id, tenantId: actor.tenantId, status: "deleted" }, { $set: { storageDeletedAt: new Date() } });
}
export const attachmentLimits = Object.freeze({ maxBytes: MAX_BYTES, allowedMimeTypes: [...ALLOWED] });
