import crypto from "node:crypto";
import mongoose from "mongoose";
import Guardian from "../models/Guardian.js";
import GuardianCommunication from "../models/GuardianCommunication.js";
import Notification from "../models/Notification.js";
import ProviderWebhookEvent from "../models/ProviderWebhookEvent.js";

const MAX_CLOCK_SKEW_SECONDS = 5 * 60;
const DELIVERY_EVENTS = new Set([
  "email.sent", "email.delivered", "email.delivery_delayed",
  "email.bounced", "email.complained", "email.failed",
]);
const statusMap = {
  "email.sent": "sent", "email.delivered": "delivered",
  "email.delivery_delayed": "delivery_delayed", "email.bounced": "bounced",
  "email.complained": "complained", "email.failed": "failed",
};
const terminal = new Set(["delivered", "bounced", "complained", "failed"]);

function verifyResendSignature(req) {
  const secret = (process.env.RESEND_WEBHOOK_SECRET || "").trim();
  if (!secret.startsWith("whsec_")) return false;
  const id = req.get("svix-id");
  const timestamp = req.get("svix-timestamp");
  const signatures = req.get("svix-signature");
  if (!id || !timestamp || !signatures || !/^\d+$/.test(timestamp)) return false;
  const timestampSeconds = Number(timestamp);
  if (!Number.isSafeInteger(timestampSeconds) || Math.abs(Date.now() / 1000 - timestampSeconds) > MAX_CLOCK_SKEW_SECONDS) return false;
  let key;
  try { key = Buffer.from(secret.slice(6), "base64"); } catch { return false; }
  if (!key.length || !Buffer.isBuffer(req.body)) return false;
  const signedContent = Buffer.concat([Buffer.from(`${id}.${timestamp}.`), req.body]);
  const expected = crypto.createHmac("sha256", key).update(signedContent).digest("base64");
  return signatures.split(" ").some((part) => {
    const [version, value] = part.split(",", 2);
    if (version !== "v1" || !value) return false;
    const a = Buffer.from(value), b = Buffer.from(expected);
    return a.length === b.length && crypto.timingSafeEqual(a, b);
  });
}

export const receiveResendWebhook = async (req, res, next) => {
  if (!verifyResendSignature(req)) return res.status(401).json({ success: false, message: "Invalid webhook signature" });
  let event;
  try { event = JSON.parse(req.body.toString("utf8")); }
  catch { return res.status(400).json({ success: false, message: "Invalid webhook JSON" }); }

  const eventId = req.get("svix-id");
  if (!eventId || !DELIVERY_EVENTS.has(event?.type)) return res.status(200).json({ success: true, ignored: true });
  const data = event.data || {};
  const emailId = data.email_id || data.id;
  if (!emailId) return res.status(200).json({ success: true, ignored: true });
  const tags = Array.isArray(data.tags) ? data.tags : [];
  const tag = (name) => tags.find((item) => item?.name === name)?.value;
  const purpose = tag("purpose") || "guardian_email_verification";
  const guardianId = tag("guardian_id");
  const notificationId = tag("notification_id");
  const tenantTag = tag("tenant_id");
  const tenantId = tenantTag && mongoose.isValidObjectId(tenantTag) ? tenantTag : null;
  const parsedDate = event.created_at ? new Date(event.created_at) : new Date();
  const occurredAt = Number.isNaN(parsedDate.getTime()) ? new Date() : parsedDate;
  const nextStatus = statusMap[event.type];
  const session = await mongoose.startSession();
  let duplicate = false;
  try {
    await session.withTransaction(async () => {
      if (await ProviderWebhookEvent.exists({ provider: "resend", eventId }).session(session)) {
        duplicate = true; return;
      }
      let tenantId = null, resourceType = null, resourceId = null, outcome = "ignored";

      if (purpose === "school_notification" && notificationId && mongoose.isValidObjectId(notificationId)) {
        const notification = await Notification.findOne({
          _id: notificationId, ...(tenantId ? { tenantId } : {}), emailMessageId: { $in: [null, emailId] },
        }).session(session);
        if (notification) {
          tenantId = notification.tenantId; resourceType = "Notification"; resourceId = notification._id;
          const previousTime = notification.emailDeliveryUpdatedAt?.getTime?.() || 0;
          const previous = notification.emailDeliveryStatus;
          const regression = terminal.has(previous) && previous !== nextStatus;
          if (occurredAt.getTime() >= previousTime && !regression) {
            await Notification.updateOne({
              _id: notification._id, tenantId: notification.tenantId,
              emailMessageId: { $in: [null, emailId] },
            }, { $set: {
              emailMessageId: emailId, emailDeliveryStatus: nextStatus,
              emailDeliveryUpdatedAt: occurredAt,
              emailDeliveredAt: nextStatus === "delivered" ? occurredAt : notification.emailDeliveredAt,
              emailLastError: ["bounced", "complained", "failed"].includes(nextStatus)
                ? String(data.reason || data.bounce?.message || event.type).slice(0, 200) : null,
            } }, { session });
            outcome = "applied";
          }
        }
      } else if (purpose === "guardian_communication" && guardianId && mongoose.isValidObjectId(guardianId)) {
        const communication = await GuardianCommunication.findOne({
          guardianId, ...(tenantId ? { tenantId } : {}), "channels.providerMessageId": emailId,
        }).session(session);
        if (communication) {
          const channel = communication.channels.find((item) => item.providerMessageId === emailId);
          tenantId = communication.tenantId; resourceType = "GuardianCommunication"; resourceId = communication._id;
          const previous = channel?.providerStatus;
          const previousTime = channel?.statusUpdatedAt?.getTime?.() || 0;
          if (occurredAt.getTime() >= previousTime && !(terminal.has(previous) && previous !== nextStatus)) {
            const update = {
              "channels.$.providerStatus": nextStatus,
              "channels.$.statusUpdatedAt": occurredAt,
              "channels.$.providerErrorMessage": ["bounced", "complained", "failed"].includes(nextStatus)
                ? String(data.reason || event.type).slice(0, 240) : null,
            };
            if (nextStatus === "delivered") update["channels.$.deliveredAt"] = occurredAt;
            if (["bounced", "complained", "failed"].includes(nextStatus)) {
              update["channels.$.status"] = "failed";
              update["channels.$.error"] = String(data.reason || event.type).slice(0, 240);
            }
            await GuardianCommunication.updateOne({
              _id: communication._id, tenantId: communication.tenantId,
              guardianId, "channels.providerMessageId": emailId,
            }, { $set: update }, { session });
            outcome = "applied";
          }
        }
      } else if (purpose === "guardian_email_verification" && guardianId && mongoose.isValidObjectId(guardianId)) {
        const guardian = await Guardian.findOne({ _id: guardianId, ...(tenantId ? { tenantId } : {}) }).session(session);
        if (guardian) { tenantId = guardian.tenantId; resourceType = "Guardian"; resourceId = guardian._id; }
        if (guardian && (!guardian.emailDeliveryEmailId || guardian.emailDeliveryEmailId === emailId)) {
          const previousTime = guardian.emailDeliveryUpdatedAt?.getTime?.() || 0;
          if (occurredAt.getTime() >= previousTime) {
            await Guardian.updateOne({ _id: guardian._id, tenantId: guardian.tenantId }, { $set: {
              emailDeliveryEmailId: emailId, emailDeliveryStatus: event.type,
              emailDeliveryUpdatedAt: occurredAt,
            } }, { session });
            outcome = "applied";
          }
        }
      }
      if (["school_notification", "guardian_communication", "guardian_email_verification"].includes(purpose) && !resourceId) {
        const retry = new Error("Provider delivery record not ready");
        retry.code = "PROVIDER_RECORD_NOT_READY";
        throw retry;
      }
      await ProviderWebhookEvent.create([{
        provider: "resend", eventId, providerMessageId: emailId, eventType: event.type,
        occurredAt, outcome, tenantId, resourceType, resourceId,
      }], { session });
    });
    return res.status(200).json({ success: true, duplicate, ignored: !duplicate });
  } catch (error) {
    if (error?.code === 11000) return res.status(200).json({ success: true, duplicate: true });
    if (error?.code === "PROVIDER_RECORD_NOT_READY") return res.status(503).json({ success: false, message: "Delivery record not ready; retry callback" });
    return next(error);
  } finally { await session.endSession(); }
};
