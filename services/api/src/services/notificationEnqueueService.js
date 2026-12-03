import Notification from "../models/Notification.js";
import { resolveAnnouncementRecipients, resolveStudentScopedRecipients } from "./notificationRecipientResolver.js";

async function insertNotifications({ tenantId, recipients, eventType, sourceType, sourceId, eventKey, title, body, link, session }) {
  if (!recipients.length) return { recipientCount: 0, queuedCount: 0 };
  const operations = recipients.map((recipient) => ({
    updateOne: {
      filter: { tenantId, recipientUserId: recipient.recipientUserId, eventKey },
      update: { $setOnInsert: {
        tenantId, ...recipient, eventType, sourceType, sourceId, eventKey, title, body, link,
        deliveryStatus: "pending", attempts: 0, nextAttemptAt: new Date(), readAt: null,
      }},
      upsert: true,
    },
  }));
  const result = await Notification.bulkWrite(operations, { ordered: false, ...(session ? { session } : {}) });
  return { recipientCount: recipients.length, queuedCount: result.upsertedCount || 0 };
}

export async function enqueueAnnouncementPublishedNotifications({ tenantId, announcement, session = null }) {
  const recipients = await resolveAnnouncementRecipients({ tenantId, announcement, session });
  return insertNotifications({
    tenantId, recipients, eventType: "announcement_published", sourceType: "Announcement",
    sourceId: announcement._id,
    eventKey: `announcement:${announcement._id}:published:${new Date(announcement.publishedAt).toISOString()}`,
    title: announcement.title, body: announcement.body, link: "/portal?tab=announcements", session,
  });
}

export async function enqueueStudentScopedNotification({
  tenantId, enrollmentIds, eventType, sourceType, sourceId, eventKey, title, body,
  link = "/portal?tab=notifications", session = null,
}) {
  const recipients = await resolveStudentScopedRecipients({ tenantId, enrollmentIds, session });
  return insertNotifications({ tenantId, recipients, eventType, sourceType, sourceId, eventKey, title, body, link, session });
}
/**
 * Enqueue one in-app message notification per currently authorized conversation
 * recipient. The caller supplies recipients only after revalidating membership.
 * The message/user key makes retries idempotent across worker crashes.
 */
export async function enqueueMessageReceivedNotifications({
  tenantId, conversationId, messageId, recipients, title, body, session = null,
}) {
  const eligible = [...new Map((recipients || []).map((recipient) => [
    String(recipient.recipientUserId), recipient,
  ])).values()];
  if (!eligible.length) return { recipientCount: 0, queuedCount: 0 };
  const operations = eligible.map((recipient) => ({
    updateOne: {
      filter: {
        tenantId,
        recipientUserId: recipient.recipientUserId,
        eventKey: `message:${messageId}:received:${recipient.recipientUserId}`,
      },
      update: { $setOnInsert: {
        tenantId,
        ...recipient,
        eventType: "message_received",
        sourceType: "Conversation",
        sourceId: conversationId,
        eventKey: `message:${messageId}:received:${recipient.recipientUserId}`,
        title,
        body,
        link: `/portal?tab=messages&conversationId=${conversationId}`,
        deliveryStatus: "pending",
        attempts: 0,
        nextAttemptAt: new Date(),
        readAt: null,
      }},
      upsert: true,
    },
  }));
  const result = await Notification.bulkWrite(operations, {
    ordered: false, ...(session ? { session } : {}),
  });
  return { recipientCount: eligible.length, queuedCount: result.upsertedCount || 0 };
}

