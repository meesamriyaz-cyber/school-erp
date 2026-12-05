import mongoose from "mongoose";
import Conversation from "../models/Conversation.js";
import ConversationExport from "../models/ConversationExport.js";
import { authorizeConversationMember } from "../services/messagingAuthorizationService.js";
import { requestConversationExport, recordConversationExportDownload } from "../services/messagingExportService.js";
import { openPrivateExport } from "../services/messagingExportStorage.js";

const fail = (res, status, message) => res.status(status).json({ success: false, message });
const actor = (req) => ({ tenantId: req.tenantId, userId: req.auth.userId, role: req.auth.role });

export async function requestMessagingExport(req, res, next) {
  try {
    if (!mongoose.isValidObjectId(req.params.conversationId)) return fail(res, 400, "Invalid conversation ID");
    if (!req.body || typeof req.body !== "object" || Array.isArray(req.body)
      || Object.keys(req.body).some((key) => !["rangeStart", "rangeEnd"].includes(key))
      || Object.keys(req.body).length !== 2) return fail(res, 400, "Provide rangeStart and rangeEnd only");
    const job = await requestConversationExport({
      ...actor(req), conversationId: req.params.conversationId,
      rangeStart: req.body.rangeStart, rangeEnd: req.body.rangeEnd,
    });
    return res.status(202).json({ success: true, data: {
      id: job._id, status: job.status, rangeStart: job.rangeStart,
      rangeEnd: job.rangeEnd, expiresAt: job.expiresAt,
    } });
  } catch (error) {
    if (["EXPORT_INVALID_ID", "EXPORT_INVALID_RANGE"].includes(error.code)) return fail(res, 400, error.message);
    if (error.code === "EXPORT_NOT_FOUND") return fail(res, 404, "Conversation not found");
    return next(error);
  }
}

export async function listMessagingExports(req, res, next) {
  try {
    if (!mongoose.isValidObjectId(req.params.conversationId)) return fail(res, 400, "Invalid conversation ID");
    const conversation = await Conversation.findOne({
      _id: req.params.conversationId, tenantId: req.tenantId,
    }).lean();
    if (!conversation || !await authorizeConversationMember({ ...actor(req), conversation, allowClosed: true })) {
      return fail(res, 404, "Conversation not found");
    }
    const data = await ConversationExport.find({
      tenantId: req.tenantId, conversationId: conversation._id, requestedBy: req.auth.userId,
    }).select("_id status rangeStart rangeEnd recordCount requestedAt generatedAt expiresAt lastErrorCode")
      .sort({ createdAt: -1, _id: -1 }).limit(50).lean();
    return res.json({ success: true, data });
  } catch (error) { return next(error); }
}

export async function downloadMessagingExport(req, res, next) {
  try {
    if (!mongoose.isValidObjectId(req.params.conversationId) || !mongoose.isValidObjectId(req.params.exportId)) {
      return fail(res, 400, "Invalid export ID");
    }
    const conversation = await Conversation.findOne({
      _id: req.params.conversationId, tenantId: req.tenantId,
    }).lean();
    if (!conversation || !await authorizeConversationMember({ ...actor(req), conversation, allowClosed: true })) {
      return fail(res, 404, "Export not found");
    }
    const job = await ConversationExport.findOne({
      _id: req.params.exportId, tenantId: req.tenantId, conversationId: conversation._id,
      requestedBy: req.auth.userId, status: "completed", expiresAt: { $gt: new Date() },
    }).select("+storageKey").lean();
    if (!job?.storageKey) return fail(res, 404, "Export not found or expired");
    await recordConversationExportDownload({ job, actor: actor(req) });
    res.set({
      "Content-Type": "application/x-ndjson",
      "Content-Disposition": `attachment; filename="conversation-export-${job._id}.jsonl"`,
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
    });
    const stream = openPrivateExport(job.storageKey);
    stream.on("error", (error) => {
      if (!res.headersSent) return next(error);
      res.destroy(error);
    });
    return stream.pipe(res);
  } catch (error) { return next(error); }
}
