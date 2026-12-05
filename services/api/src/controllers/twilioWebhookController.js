import crypto from "node:crypto";
import mongoose from "mongoose";
import GuardianCommunication from "../models/GuardianCommunication.js";
import ProviderWebhookEvent from "../models/ProviderWebhookEvent.js";
import { isValidTwilioSignature } from "../utils/twilioSignature.js";

const validStatuses = new Set(["accepted", "queued", "sending", "sent", "delivered", "undelivered", "failed", "canceled", "read"]);
const rank = { accepted: 0, queued: 1, sending: 2, sent: 3, delivered: 4, read: 5 };
const terminal = new Set(["delivered", "read", "failed", "undelivered", "canceled"]);

const stablePayload = (value) => Object.fromEntries(Object.entries(value || {}).sort(([a], [b]) => a.localeCompare(b)));
const eventKey = (body) => crypto.createHash("sha256").update(JSON.stringify(stablePayload(body))).digest("hex");

export const receiveTwilioStatus = async (req, res, next) => {
  const session = await mongoose.startSession();
  try {
    const callbackUrl = (process.env.TWILIO_STATUS_CALLBACK_URL || "").trim();
    const authToken = (process.env.TWILIO_AUTH_TOKEN || "").trim();
    const expectedAccountSid = (process.env.TWILIO_ACCOUNT_SID || "").trim();
    const signature = req.get("X-Twilio-Signature");
    if (!callbackUrl || !authToken || !expectedAccountSid || !isValidTwilioSignature({
      url: callbackUrl, params: req.body, signature, authToken,
    })) return res.status(403).json({ success: false, message: "Invalid Twilio webhook signature" });
    if (req.body.AccountSid !== expectedAccountSid) {
      return res.status(403).json({ success: false, message: "Unexpected Twilio account" });
    }

    const messageSid = String(req.body.MessageSid || "").trim();
    const providerStatus = String(req.body.MessageStatus || req.body.SmsStatus || "").toLowerCase();
    if (!/^(SM|MM)[a-fA-F0-9]{32}$/.test(messageSid) || !validStatuses.has(providerStatus)) {
      return res.status(400).json({ success: false, message: "Invalid Twilio status callback payload" });
    }
    const id = eventKey(req.body);
    const occurredAt = new Date();
    let duplicate = false;
    await session.withTransaction(async () => {
      const existingEvent = await ProviderWebhookEvent.findOne({ provider: "twilio", eventId: id }).session(session).lean();
      if (existingEvent) { duplicate = true; return; }

      const record = await GuardianCommunication.findOne({
        "channels.providerMessageId": messageSid,
      }).session(session);
      if (!record) {
        const error = new Error("Provider message record not ready");
        error.code = "PROVIDER_RECORD_NOT_READY";
        throw error;
      }
      const channel = record.channels.find((item) => item.providerMessageId === messageSid);
      const currentStatus = channel?.providerStatus || "accepted";
      const currentTime = channel?.statusUpdatedAt?.getTime?.() || 0;
      const incomingTime = req.body.RawDlrDoneDate ? Date.parse(req.body.RawDlrDoneDate) : occurredAt.getTime();
      const older = Number.isFinite(incomingTime) && incomingTime < currentTime;
      const regresses = terminal.has(currentStatus) && currentStatus !== providerStatus
        || (rank[providerStatus] !== undefined && rank[currentStatus] !== undefined && rank[providerStatus] < rank[currentStatus]);
      let outcome = "ignored";
      if (!older && !regresses) {
        const update = {
          "channels.$.providerStatus": providerStatus,
          "channels.$.providerErrorCode": req.body.ErrorCode ? String(req.body.ErrorCode).slice(0, 40) : null,
          "channels.$.providerErrorMessage": req.body.ErrorMessage ? String(req.body.ErrorMessage).slice(0, 240) : null,
          "channels.$.statusUpdatedAt": Number.isFinite(incomingTime) ? new Date(incomingTime) : occurredAt,
        };
        if (providerStatus === "delivered" || providerStatus === "read") update["channels.$.deliveredAt"] = Number.isFinite(incomingTime) ? new Date(incomingTime) : occurredAt;
        if (["failed", "undelivered", "canceled"].includes(providerStatus)) {
          update["channels.$.status"] = providerStatus === "canceled" ? "skipped" : "failed";
          update["channels.$.error"] = String(req.body.ErrorMessage || `Twilio reported ${providerStatus}`).slice(0, 240);
        }
        await GuardianCommunication.updateOne({
          _id: record._id, tenantId: record.tenantId, "channels.providerMessageId": messageSid,
        }, { $set: update }, { session });
        outcome = "applied";
      }
      await ProviderWebhookEvent.create([{
        provider: "twilio", eventId: id, providerMessageId: messageSid,
        eventType: providerStatus, occurredAt, outcome, tenantId: record.tenantId,
        resourceType: "GuardianCommunication", resourceId: record._id,
      }], { session });
    });
    return res.status(200).json({ success: true, duplicate, matched: !duplicate });
  } catch (error) {
    if (error?.code === 11000) return res.status(200).json({ success: true, duplicate: true });
    if (error?.code === "PROVIDER_RECORD_NOT_READY") return res.status(503).json({ success: false, message: "Message record not ready; retry callback" });
    return next(error);
  } finally { await session.endSession(); }
};
