import { randomUUID } from "node:crypto";
import mongoose from "mongoose";

import MessageEventOutbox from "../models/MessageEventOutbox.js";
import Conversation from "../models/Conversation.js";
import ConversationMember from "../models/ConversationMember.js";
import Message from "../models/Message.js";
import MessageReceipt from "../models/MessageReceipt.js";
import User from "../models/User.js";
import { authorizeConversationMember } from "./messagingAuthorizationService.js";
import { enqueueMessageReceivedNotifications } from "./notificationEnqueueService.js";
import {
  markWorkerStarted,
  markWorkerHeartbeat,
  markWorkerCycleStarted,
  markWorkerCycleSucceeded,
  markWorkerCycleFailed,
  markWorkerStopped,
} from "./workerHealth.js";

const MAX_ATTEMPTS = 8;
const MAX_BACKOFF_MS = 60 * 60 * 1000;
const PROCESSING_LEASE_MS = 5 * 60 * 1000;
const POLL_INTERVAL_MS = 5000;
let workerTimer = null;
let workerRunning = false;

const safeError = (error) => typeof error?.message === "string"
  ? error.message.replace(/[\r\n\t]/g, " ").slice(0, 200)
  : "Unknown messaging event processing error";

const withSession = (query, session) => query.session(session);

async function processClaimedMessageEvent(event, processingToken) {
  const session = await mongoose.startSession();
  try {
    await session.withTransaction(async () => {
      const current = await withSession(MessageEventOutbox.findOne({
        _id: event._id,
        tenantId: event.tenantId,
        status: "processing",
        processingToken,
      }), session).lean();
      if (!current) return;

      const conversation = await withSession(Conversation.findOne({
        _id: event.conversationId, tenantId: event.tenantId,
      }), session).lean();
      if (!conversation) {
        // Outbox writes commit with their source records; missing sources are terminal.
        const terminal = await MessageEventOutbox.updateOne({
          _id: event._id, tenantId: event.tenantId, status: "processing", processingToken,
        }, {
          $set: { status: "failed", lastError: "Conversation source record is missing" },
          $unset: { processingStartedAt: 1, processingToken: 1 },
        }, { session });
        if (terminal.matchedCount !== 1) {
          throw Object.assign(new Error("Messaging event claim is no longer current"), { code: "MESSAGING_EVENT_CLAIM_STALE" });
        }
        return;
      }

      // Membership and conversation lifecycle events carry no message payload.
      // Their authoritative state is already committed with the event; acknowledge
      // them here so valid event types cannot remain pending indefinitely.
      if (["member.added", "member.removed", "conversation.closed"].includes(event.eventType)) {
        const acknowledgement = await MessageEventOutbox.updateOne({
          _id: event._id, tenantId: event.tenantId, status: "processing", processingToken,
        }, {
          $set: { status: "delivered", deliveredAt: new Date(), lastError: null },
          $unset: { processingStartedAt: 1, processingToken: 1 },
        }, { session });
        if (acknowledgement.matchedCount !== 1) {
          throw Object.assign(new Error("Messaging event claim is no longer current"), { code: "MESSAGING_EVENT_CLAIM_STALE" });
        }
        return;
      }

      const message = await withSession(Message.findOne({
        _id: event.messageId,
        tenantId: event.tenantId,
        conversationId: event.conversationId,
      }), session).lean();
      if (!message) {
        const terminal = await MessageEventOutbox.updateOne({
          _id: event._id, tenantId: event.tenantId, status: "processing", processingToken,
        }, {
          $set: { status: "failed", lastError: "Message source record is missing" },
          $unset: { processingStartedAt: 1, processingToken: 1 },
        }, { session });
        if (terminal.matchedCount !== 1) {
          throw Object.assign(new Error("Messaging event claim is no longer current"), { code: "MESSAGING_EVENT_CLAIM_STALE" });
        }
        return;
      }

      // Edits and deletions are state-sync events; they must not enqueue another receipt.
      if (event.eventType === "message.edited" || event.eventType === "message.deleted") {
        const acknowledgement = await MessageEventOutbox.updateOne({
          _id: event._id, tenantId: event.tenantId, status: "processing", processingToken,
        }, {
          $set: { status: "delivered", deliveredAt: new Date(), lastError: null },
          $unset: { processingStartedAt: 1, processingToken: 1 },
        }, { session });
        if (acknowledgement.matchedCount !== 1) {
          throw Object.assign(new Error("Messaging event claim is no longer current"), { code: "MESSAGING_EVENT_CLAIM_STALE" });
        }
        return;
      }

      if (event.eventType !== "message.created") {
        throw Object.assign(new Error("Unsupported messaging outbox event type"), { code: "MESSAGING_EVENT_TYPE_UNSUPPORTED" });
      }

      const requestedIds = [...new Set((event.payload?.recipientUserIds || []).map(String))]
        .filter((id) => mongoose.isValidObjectId(id));
      const members = requestedIds.length ? await withSession(ConversationMember.find({
        tenantId: event.tenantId,
        conversationId: event.conversationId,
        userId: { $in: requestedIds },
        status: "active",
      }), session).lean() : [];

      const recipients = [];
      for (const member of (["active", "edited"].includes(message.status) ? members : [])) {
        const eligible = await authorizeConversationMember({
          tenantId: event.tenantId,
          userId: member.userId,
          role: member.roleAtJoin,
          conversation,
          allowClosed: true,
          session,
        });
        if (eligible) {
          recipients.push({
            recipientUserId: member.userId,
            recipientRole: member.roleAtJoin,
            relatedStudentIds: conversation.studentId ? [conversation.studentId] : [],
          });
        }
      }

      const sender = await withSession(User.findOne({
        _id: message.senderUserId, tenantId: event.tenantId,
      }), session).select("firstName lastName").lean();
      const senderName = [sender?.firstName, sender?.lastName].filter(Boolean).join(" ").trim() || "A participant";

      await enqueueMessageReceivedNotifications({
        tenantId: event.tenantId,
        conversationId: event.conversationId,
        messageId: event.messageId,
        recipients,
        title: `New message from ${senderName}`.slice(0, 160),
        body: message.body,
        session,
      });

      if (recipients.length) {
        await MessageReceipt.updateMany({
          tenantId: event.tenantId,
          conversationId: event.conversationId,
          messageId: event.messageId,
          userId: { $in: recipients.map((recipient) => recipient.recipientUserId) },
          deliveredAt: null,
        }, { $set: { deliveredAt: new Date() } }, { session });
      }

      const acknowledgement = await MessageEventOutbox.updateOne({
        _id: event._id,
        tenantId: event.tenantId,
        status: "processing",
        processingToken,
      }, {
        $set: { status: "delivered", deliveredAt: new Date(), lastError: null },
        $unset: { processingStartedAt: 1, processingToken: 1 },
      }, { session });

      // A worker whose lease was reclaimed must not commit the notification
      // and receipt side effects as if it still owned the event.
      if (acknowledgement.matchedCount !== 1) {
        throw Object.assign(new Error("Messaging event claim is no longer current"), {
          code: "MESSAGING_EVENT_CLAIM_STALE",
        });
      }
    });
  } finally {
    await session.endSession();
  }
}

/**
 * Claims and handles messaging outbox events. Notification creation, receipt
 * delivery timestamps and outbox acknowledgement commit together. Provider
 * delivery remains the responsibility of notificationDeliveryService.
 */
export async function processPendingMessageEvents({ batchSize = 50 } = {}) {
  if (workerRunning) return { processed: 0, skipped: true };
  workerRunning = true;
  markWorkerCycleStarted("messagingEventOutbox");
  let processed = 0;
  try {
    for (let index = 0; index < Math.min(Math.max(batchSize, 1), 100); index += 1) {
      markWorkerHeartbeat("messagingEventOutbox");
      const now = new Date();
      const processingToken = randomUUID();
      const event = await MessageEventOutbox.findOneAndUpdate(
        {
          eventType: { $in: ["message.created", "message.edited", "message.deleted", "member.added", "member.removed", "conversation.closed"] },
          $or: [
            { status: "pending", attempts: { $lt: MAX_ATTEMPTS }, nextAttemptAt: { $lte: now } },
            {
              status: "processing",
              attempts: { $lte: MAX_ATTEMPTS },
              processingStartedAt: { $lte: new Date(now.getTime() - PROCESSING_LEASE_MS) },
            },
          ],
        },
        {
          $set: { status: "processing", processingStartedAt: now, processingToken },
          $inc: { attempts: 1 },
        },
        { returnDocument: "after", sort: { nextAttemptAt: 1, createdAt: 1 } },
      ).select("+processingToken").lean();

      if (!event) break;
      if (event.attempts > MAX_ATTEMPTS) {
        await MessageEventOutbox.updateOne({
          _id: event._id, status: "processing", processingToken,
        }, {
          $set: { status: "failed", lastError: "Processing lease expired after the final attempt" },
          $unset: { processingStartedAt: 1, processingToken: 1 },
        });
        processed += 1;
        continue;
      }

      try {
        await processClaimedMessageEvent(event, processingToken);
        const current = await MessageEventOutbox.findOne({
          _id: event._id, status: { $in: ["delivered", "failed"] },
        }).select("_id").lean();
        if (current) processed += 1;
      } catch (error) {
        const backoff = Math.min(1000 * (2 ** Math.max(event.attempts - 1, 0)), MAX_BACKOFF_MS);
        await MessageEventOutbox.updateOne({
          _id: event._id, status: "processing", processingToken,
        }, {
          $set: {
            status: event.attempts >= MAX_ATTEMPTS ? "failed" : "pending",
            nextAttemptAt: new Date(Date.now() + backoff),
            lastError: safeError(error),
          },
          $unset: { processingStartedAt: 1, processingToken: 1 },
        });
        console.error("Messaging event outbox processing failed", {
          outboxId: String(event._id),
          eventType: event.eventType,
          attempts: event.attempts,
          errorName: error?.name || "Error",
          errorMessage: safeError(error),
        });
      }
    }
    markWorkerCycleSucceeded("messagingEventOutbox", processed);
    return { processed, skipped: false };
  } catch (error) {
    markWorkerCycleFailed("messagingEventOutbox", error);
    console.error("Messaging event outbox polling failed", {
      errorName: error?.name || "Error",
      errorMessage: safeError(error),
    });
    return { processed, skipped: false, failed: true };
  } finally {
    workerRunning = false;
  }
}

export function startMessagingEventOutboxWorker() {
  if (workerTimer) return;
  markWorkerStarted("messagingEventOutbox");
  void processPendingMessageEvents();
  workerTimer = setInterval(() => { void processPendingMessageEvents(); }, POLL_INTERVAL_MS);
  workerTimer.unref?.();
}

export async function stopMessagingEventOutboxWorker() {
  if (workerTimer) clearInterval(workerTimer);
  workerTimer = null;
  while (workerRunning) await new Promise((resolve) => setTimeout(resolve, 25));
  markWorkerStopped("messagingEventOutbox");
}

export const messagingEventOutboxPolicy = Object.freeze({
  maxAttempts: MAX_ATTEMPTS,
  maxBackoffMs: MAX_BACKOFF_MS,
  processingLeaseMs: PROCESSING_LEASE_MS,
  pollIntervalMs: POLL_INTERVAL_MS,
});
