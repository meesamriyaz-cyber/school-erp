import mongoose from "mongoose";
import { randomUUID } from "node:crypto";

import Conversation from "../models/Conversation.js";
import ConversationMember from "../models/ConversationMember.js";
import Message from "../models/Message.js";
import MessageReceipt from "../models/MessageReceipt.js";
import MessageEventOutbox from "../models/MessageEventOutbox.js";
import MessageAttachment from "../models/MessageAttachment.js";
import MessagingAuditLog from "../models/MessagingAuditLog.js";
import { deletePrivateAttachment } from "./messagingAttachmentStorage.js";
import { authorizeConversationMember } from "./messagingAuthorizationService.js";
import { assertTenantMessagingPolicy } from "./messagingPolicyService.js";

const validId = mongoose.isValidObjectId;
const inSession = (query, session) => session ? query.session(session) : query;

function failure(code, message) {
  return Object.assign(new Error(message), { code });
}

async function loadAuthorizedConversation({ tenantId, conversationId, userId, role, session }) {
  const conversation = await inSession(Conversation.findOne({
    _id: conversationId, tenantId, status: "open",
  }), session).lean();
  if (!conversation) throw failure("CONVERSATION_NOT_FOUND", "Conversation not found");
  const authorized = await authorizeConversationMember({
    tenantId, userId, role, conversation, allowClosed: false, session,
  });
  if (!authorized) throw failure("MESSAGING_FORBIDDEN", "You are no longer allowed to access this conversation");
  return conversation;
}

function validateActor({ tenantId, conversationId, userId, role }) {
  if (![tenantId, conversationId, userId].every(validId) || !role || role === "platform_admin") {
    throw failure("MESSAGING_INVALID_INPUT", "Valid school conversation and participant are required");
  }
}

async function appendLifecycleEvent({ tenantId, conversationId, messageId, eventType, actorUserId, session }) {
  await MessageEventOutbox.create([{
    tenantId,
    eventId: `message:${messageId}:${eventType.split(".")[1]}:${randomUUID()}`,
    eventType,
    conversationId,
    messageId,
    payload: { messageId: String(messageId), actorUserId: String(actorUserId) },
  }], { session });
}

export async function editConversationMessage({
  tenantId, conversationId, messageId, userId, role, body,
}) {
  validateActor({ tenantId, conversationId, userId, role });
  if (!validId(messageId) || typeof body !== "string" || !body.trim() || body.trim().length > 5000) {
    throw failure("MESSAGING_INVALID_BODY", "Edited message must contain 1 to 5,000 characters");
  }
  const session = await mongoose.startSession();
  let result;
  try {
    await session.withTransaction(async () => {
      const conversation = await loadAuthorizedConversation({ tenantId, conversationId, userId, role, session });
      await assertTenantMessagingPolicy({ tenantId, action: "edit", actorRole: role, conversation, session });
      const message = await inSession(Message.findOne({
        _id: messageId, tenantId, conversationId, status: { $in: ["active", "edited"] },
      }), session);
      if (!message) throw failure("MESSAGE_NOT_FOUND", "Message not found");
      if (String(message.senderUserId) !== String(userId)) {
        throw failure("MESSAGE_EDIT_FORBIDDEN", "You can edit only messages you sent");
      }
      message.body = body.trim();
      message.status = "edited";
      message.editedAt = new Date();
      message.editedBy = userId;
      await message.save({ session });
      await Conversation.updateOne({
        _id: conversationId, tenantId, lastMessageId: message._id,
      }, {
        $set: { lastMessagePreview: message.body.slice(0, 180) },
      }, { session });
      await appendLifecycleEvent({
        tenantId, conversationId, messageId, eventType: "message.edited", actorUserId: userId, session,
      });
      result = message.toObject();
    });
  } finally {
    await session.endSession();
  }
  return result;
}

export async function deleteConversationMessage({
  tenantId, conversationId, messageId, userId, role,
}) {
  validateActor({ tenantId, conversationId, userId, role });
  if (!validId(messageId)) throw failure("MESSAGING_INVALID_INPUT", "A valid message ID is required");
  const session = await mongoose.startSession();
  let result;
  let attachmentStorageKeys = [];
  try {
    await session.withTransaction(async () => {
      const conversation = await loadAuthorizedConversation({ tenantId, conversationId, userId, role, session });
      await assertTenantMessagingPolicy({ tenantId, action: "delete", actorRole: role, conversation, session });
      const message = await inSession(Message.findOne({
        _id: messageId, tenantId, conversationId, status: { $in: ["active", "edited"] },
      }), session);
      if (!message) throw failure("MESSAGE_NOT_FOUND", "Message not found");
      if (String(message.senderUserId) !== String(userId)) {
        throw failure("MESSAGE_DELETE_FORBIDDEN", "You can delete only messages you sent");
      }
      const attachments = await inSession(MessageAttachment.find({ tenantId, conversationId, messageId: message._id, status: "active" }), session).select("_id storageKey").lean();
      attachmentStorageKeys = attachments.map((item) => item.storageKey);
      if (attachments.length) {
        await inSession(MessageAttachment.updateMany({ _id: { $in: attachments.map((item) => item._id) }, tenantId, status: "active" }, { $set: { status: "deleted" } }), session);
        await MessagingAuditLog.create(attachments.map((item) => ({ tenantId, conversationId, actorUserId: userId, actorRole: role, action: "attachment.deleted", newValue: String(item._id) })), { session, ordered: true });
      }
      message.status = "deleted";
      message.deletedAt = new Date();
      message.deletedBy = userId;
      await message.save({ session });
      const lastMessageConversation = await inSession(Conversation.findOne({
        _id: conversationId, tenantId, lastMessageId: message._id,
      }), session).select("_id").lean();
      if (lastMessageConversation) {
        const previousMessage = await inSession(Message.findOne({
          tenantId, conversationId, status: { $in: ["active", "edited"] },
        }).sort({ createdAt: -1, _id: -1 }), session).select("_id body createdAt").lean();
        await Conversation.updateOne({ _id: conversationId, tenantId }, {
          $set: {
            lastMessageId: previousMessage?._id || null,
            lastMessageAt: previousMessage?.createdAt || null,
            lastMessagePreview: previousMessage?.body?.slice(0, 180) || "",
          },
        }, { session });
      }
      await appendLifecycleEvent({
        tenantId, conversationId, messageId, eventType: "message.deleted", actorUserId: userId, session,
      });
      result = { _id: message._id, status: message.status, deletedAt: message.deletedAt };
    });
  } finally {
    await session.endSession();
  }
  for (const key of attachmentStorageKeys) {
    await deletePrivateAttachment(key);
    await MessageAttachment.updateOne({ tenantId, storageKey: key, status: "deleted", storageDeletedAt: null }, { $set: { storageDeletedAt: new Date() } });
  }
  return result;
}

export async function markConversationMessagesRead({
  tenantId, conversationId, userId, role,
}) {
  validateActor({ tenantId, conversationId, userId, role });
  const session = await mongoose.startSession();
  let result;
  try {
    await session.withTransaction(async () => {
      await loadAuthorizedConversation({ tenantId, conversationId, userId, role, session });
      const membership = await inSession(ConversationMember.findOne({
        tenantId, conversationId, userId, roleAtJoin: role, status: "active",
      }), session);
      if (!membership) throw failure("MESSAGING_FORBIDDEN", "Active conversation membership is required");

      const latestMessage = await inSession(Message.findOne({
        tenantId, conversationId,
      }).sort({ createdAt: -1, _id: -1 }), session).select("_id").lean();

      const updated = await MessageReceipt.updateMany({
        tenantId, conversationId, userId, readAt: null,
      }, { $set: { readAt: new Date() } }, { session });

      membership.lastReadMessageId = latestMessage?._id || membership.lastReadMessageId;
      membership.lastReadAt = new Date();
      await membership.save({ session });

      result = {
        read: true,
        updatedReceipts: updated.modifiedCount,
        lastReadMessageId: membership.lastReadMessageId || null,
        lastReadAt: membership.lastReadAt,
      };
    });
  } finally {
    await session.endSession();
  }
  return result;
}
