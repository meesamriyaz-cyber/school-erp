import mongoose from "mongoose";
import Notification from "../models/Notification.js";
import ProviderWebhookEvent from "../models/ProviderWebhookEvent.js";
import NotificationDeliveryAudit from "../models/NotificationDeliveryAudit.js";

const validId = mongoose.isValidObjectId;
const error = (res, status, message) => res.status(status).json({ success: false, message });

export async function getNotificationDeliveryOperations(req, res, next) {
  try {
    const now = new Date();
    const staleBefore = new Date(now.getTime() - 5 * 60 * 1000);
    const since = new Date(now.getTime() - 24 * 60 * 60 * 1000);
    const [
      pending, processing, staleProcessing, failed, delivered, cancelled,
      emailAccepted, emailDelivered, emailFailed, emailUnknown,
      oldestPending, recentProviderEvents,
    ] = await Promise.all([
      Notification.countDocuments({ tenantId: req.tenantId, deliveryStatus: "pending" }),
      Notification.countDocuments({ tenantId: req.tenantId, deliveryStatus: "processing" }),
      Notification.countDocuments({ tenantId: req.tenantId, deliveryStatus: "processing", processingStartedAt: { $lte: staleBefore } }),
      Notification.countDocuments({ tenantId: req.tenantId, deliveryStatus: "failed" }),
      Notification.countDocuments({ tenantId: req.tenantId, deliveryStatus: "delivered" }),
      Notification.countDocuments({ tenantId: req.tenantId, deliveryStatus: "cancelled" }),
      Notification.countDocuments({ tenantId: req.tenantId, emailDeliveryStatus: "accepted" }),
      Notification.countDocuments({ tenantId: req.tenantId, emailDeliveryStatus: "delivered" }),
      Notification.countDocuments({ tenantId: req.tenantId, emailDeliveryStatus: { $in: ["failed", "bounced", "complained"] } }),
      Notification.countDocuments({ tenantId: req.tenantId, emailDeliveryStatus: "unknown" }),
      Notification.findOne({ tenantId: req.tenantId, deliveryStatus: "pending" }).select("createdAt").sort({ createdAt: 1 }).lean(),
      ProviderWebhookEvent.countDocuments({ tenantId: req.tenantId, createdAt: { $gte: since } }),
    ]);
    return res.json({ success: true, data: {
      notificationQueue: { pending, processing, staleProcessing, failed, delivered, cancelled,
        oldestPendingAt: oldestPending?.createdAt || null,
        oldestPendingAgeMs: oldestPending ? Math.max(0, now.getTime() - oldestPending.createdAt.getTime()) : 0 },
      emailProvider: { accepted: emailAccepted, delivered: emailDelivered, failed: emailFailed, unknown: emailUnknown },
      providerWebhookEventsLast24Hours: recentProviderEvents,
      generatedAt: now,
    } });
  } catch (err) { return next(err); }
}

export async function retryFailedNotification(req, res, next) {
  const session = await mongoose.startSession();
  try {
    if (!validId(req.params.notificationId)) return error(res, 400, "Invalid notification ID");
    let notification = null;
    await session.withTransaction(async () => {
      notification = await Notification.findOneAndUpdate({
        _id: req.params.notificationId, tenantId: req.tenantId, deliveryStatus: "failed",
      }, {
        $set: { deliveryStatus: "pending", attempts: 0, nextAttemptAt: new Date(), lastError: null },
        $unset: { processingStartedAt: 1, processingToken: 1 },
      }, { new: false, session }).select("_id attempts emailDeliveryStatus").lean();
      if (!notification) return;
      await NotificationDeliveryAudit.create([{
        tenantId: req.tenantId, notificationId: notification._id,
        actorUserId: req.auth.userId, actorRole: req.auth.role,
        action: "retry_requested", previousAttempts: notification.attempts,
      }], { session });
    });
    if (!notification) return error(res, 409, "Notification is not failed or has already been retried");
    return res.status(202).json({ success: true, data: {
      notificationId: notification._id, status: "pending",
      providerResendSuppressedWhenOutcomeUnknown: notification.emailDeliveryStatus === "unknown",
    }, message: "Failed in-app notification queued for retry" });
  } catch (err) { return next(err); }
  finally { await session.endSession(); }
}
