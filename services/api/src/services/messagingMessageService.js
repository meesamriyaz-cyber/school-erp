import mongoose from "mongoose";

import Conversation from "../models/Conversation.js";
import ConversationMember from "../models/ConversationMember.js";
import Message from "../models/Message.js";
import MessageReceipt from "../models/MessageReceipt.js";
import MessageEventOutbox from "../models/MessageEventOutbox.js";
import MessageAttachment from "../models/MessageAttachment.js";
import { getConversationPolicy, authorizeConversationMember } from "./messagingAuthorizationService.js";
import { assertTenantMessagingPolicy } from "./messagingPolicyService.js";
import { canRoleUploadMessagingAttachments } from "./messagingAttachmentPolicyService.js";

const validId = mongoose.isValidObjectId;
const sameId = (left, right) => String(left || "") === String(right || "");
const inSession = (query, session) => session ? query.session(session) : query;

function failure(code, message) {
  return Object.assign(new Error(message), { code });
}

export function assertCanPostMessage({ conversation, senderMembership }) {
  if (!senderMembership) {
    throw failure("MESSAGING_FORBIDDEN", "An active group membership is required to send messages");
  }
  if (conversation?.settings?.onlyAdminsCanPost === true
    && !["owner", "moderator"].includes(senderMembership.memberType)) {
    throw failure("MESSAGING_FORBIDDEN", "Only group owners and moderators can post in this announcement");
  }
}

export function validateTextMessageInput({ conversationId, senderUserId, senderRole, body, clientMessageId = null, replyToMessageId = null }) {
  if (!validId(conversationId) || !validId(senderUserId)
    || !senderRole || senderRole === "platform_admin") {
    throw failure("MESSAGING_INVALID_INPUT", "Valid school conversation and sender are required");
  }
  if (typeof body !== "string" || !body.trim() || body.trim().length > 5000) {
    throw failure("MESSAGING_INVALID_BODY", "Message must contain 1 to 5,000 characters");
  }
  if (clientMessageId !== null
    && (typeof clientMessageId !== "string" || !clientMessageId.trim() || clientMessageId.trim().length > 120)) {
    throw failure("MESSAGING_INVALID_CLIENT_ID", "Client message ID must contain 1 to 120 characters");
  }
  if (replyToMessageId !== null && !validId(replyToMessageId)) {
    throw failure("MESSAGING_INVALID_INPUT", "A valid reply target is required");
  }
  return {
    conversationId,
    senderUserId,
    senderRole,
    body: body.trim(),
    clientMessageId: clientMessageId?.trim() || null,
    replyToMessageId: replyToMessageId || null,
  };
}

/**
 * Persists a text message, recipient receipts, conversation metadata and an
 * outbox event atomically. The database remains the source of truth; workers
 * may deliver outbox events at least once and must deduplicate by eventId.
 */
export async function sendConversationMessage({
  tenantId,
  conversationId,
  senderUserId,
  senderRole,
  body,
  clientMessageId = null,
  replyToMessageId = null,
  attachmentIds = [],
}) {
  if (!validId(tenantId)) throw failure("MESSAGING_INVALID_TENANT", "A valid school tenant is required");
  const input = validateTextMessageInput({
    conversationId, senderUserId, senderRole,
    body: body || (Array.isArray(attachmentIds) && attachmentIds.length ? "Attachment" : body),
    clientMessageId, replyToMessageId,
  });
  if (!Array.isArray(attachmentIds) || attachmentIds.length > 10 || attachmentIds.some((id) => !validId(id)) || new Set(attachmentIds.map(String)).size !== attachmentIds.length) {
    throw failure("MESSAGING_INVALID_INPUT", "Provide up to 10 unique valid attachment IDs");
  }
  const session = await mongoose.startSession();
  let result;
  try {
    await session.withTransaction(async () => {
      const conversation = await inSession(Conversation.findOne({
        _id: input.conversationId, tenantId, status: "open",
      }), session).lean();
      if (!conversation) throw failure("CONVERSATION_NOT_FOUND", "Conversation not found");

      const authorized = await authorizeConversationMember({
        tenantId, userId: senderUserId, role: senderRole,
        conversation, allowClosed: false, session,
      });
      if (!authorized) throw failure("MESSAGING_FORBIDDEN", "You are no longer allowed to send messages in this conversation");
      await assertTenantMessagingPolicy({
        tenantId, action: "send", actorRole: senderRole, conversation, session,
      });

      if (input.replyToMessageId) {
        if (conversation.settings?.allowReplies === false) {
          throw failure("MESSAGING_REPLIES_DISABLED", "Replies are disabled for this conversation");
        }
        const replyTarget = await inSession(Message.findOne({
          _id: input.replyToMessageId, tenantId, conversationId: conversation._id,
          status: { $in: ["active", "edited"] },
        }), session).select("_id").lean();
        if (!replyTarget) throw failure("MESSAGING_REPLY_TARGET_NOT_FOUND", "Reply target is not available in this conversation");
      }

      if (input.clientMessageId) {
        const existingMessage = await inSession(Message.findOne({
          tenantId, conversationId: conversation._id,
          senderUserId, clientMessageId: input.clientMessageId,
        }), session).lean();
        if (existingMessage) {
          result = { message: existingMessage, created: false };
          return;
        }
      }

      const activeMembers = await inSession(ConversationMember.find({
        tenantId, conversationId: conversation._id, status: "active",
      }), session).lean();
      const senderMembership = activeMembers.find((member) => sameId(member.userId, senderUserId));
      // Class announcements are broadcast-only; enforce this at the
      // service boundary rather than relying on a hidden client composer.
      assertCanPostMessage({ conversation, senderMembership });
      let recipients = activeMembers.filter((member) => !sameId(member.userId, senderUserId));
      const eligibleRecipients = [];
      for (const member of recipients) {
        const eligible = await authorizeConversationMember({
          tenantId, userId: member.userId, role: member.roleAtJoin,
          conversation, allowClosed: false, session,
        });
        if (!eligible) {
          // Class audiences are snapshots of active enrollments at creation.
          // A later transfer or account deactivation must not block delivery to
          // the remaining currently eligible students.
          if (conversation.type === "class_group" && member.roleAtJoin === "student") continue;
          throw failure("MESSAGING_RECIPIENT_INACTIVE", "A conversation participant is no longer eligible to receive messages");
        }
        eligibleRecipients.push(member);
      }
      recipients = eligibleRecipients;
      if (!recipients.length) throw failure("MESSAGING_NO_RECIPIENTS", "This conversation has no active recipients");

      if (attachmentIds.length) {
        const policy = await getConversationPolicy(tenantId, session);
        if (!canRoleUploadMessagingAttachments(policy || {}, senderRole, conversation.type)) {
          throw failure("MESSAGING_POLICY_BLOCKED", "Your role is not permitted to send attachments by school policy");
        }
        const ready = await inSession(MessageAttachment.find({
          _id: { $in: attachmentIds }, tenantId, conversationId: conversation._id,
          uploadedBy: senderUserId, messageId: null, scanStatus: "clean", status: "active",
        }), session).select("_id").lean();
        if (ready.length !== attachmentIds.length) throw failure("MESSAGING_ATTACHMENT_NOT_READY", "Attachments must pass scanning before they can be sent");
      }

      const [message] = await Message.create([{
        tenantId,
        conversationId: conversation._id,
        senderUserId,
        senderRole,
        body: input.body,
        messageType: attachmentIds.length ? "file" : "text",
        attachmentIds,
        status: "active",
        ...(input.clientMessageId ? { clientMessageId: input.clientMessageId } : {}),
        ...(input.replyToMessageId ? { replyToMessageId: input.replyToMessageId } : {}),
      }], { session });

      if (attachmentIds.length) {
        const linked = await MessageAttachment.updateMany({
          _id: { $in: attachmentIds }, tenantId, conversationId: conversation._id,
          uploadedBy: senderUserId, messageId: null, scanStatus: "clean", status: "active",
        }, { $set: { messageId: message._id } }, { session });
        if (linked.modifiedCount !== attachmentIds.length) throw failure("MESSAGING_ATTACHMENT_NOT_READY", "Attachment linking lost a concurrent update");
      }

      await MessageReceipt.create(recipients.map((member) => ({
        tenantId,
        conversationId: conversation._id,
        messageId: message._id,
        userId: member.userId,
      })), { session, ordered: true });

      const eventId = `message:${message._id}:created`;
      await MessageEventOutbox.create([{
        tenantId,
        eventId,
        eventType: "message.created",
        conversationId: conversation._id,
        messageId: message._id,
        payload: {
          messageId: String(message._id),
          senderUserId: String(senderUserId),
          recipientUserIds: recipients.map((member) => String(member.userId)),
        },
      }], { session });

      const updated = await Conversation.updateOne({
        _id: conversation._id, tenantId, status: "open",
      }, {
        $set: {
          lastMessageId: message._id,
          lastMessageAt: message.createdAt || new Date(),
          lastMessagePreview: input.body.slice(0, 180),
        },
      }, { session });
      if (!updated.matchedCount) {
        throw failure("CONVERSATION_CLOSED", "This conversation is closed");
      }

      result = { message: message.toObject(), created: true };
    });
  } catch (error) {
    if (error?.code === 11000 && input.clientMessageId) {
      const existingMessage = await Message.findOne({
        tenantId, conversationId: input.conversationId,
        senderUserId, clientMessageId: input.clientMessageId,
      }).lean();
      if (existingMessage) return { message: existingMessage, created: false };
    }
    throw error;
  } finally {
    await session.endSession();
  }
  return result;
}
