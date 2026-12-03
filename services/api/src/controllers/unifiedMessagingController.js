import mongoose from "mongoose";

import Conversation from "../models/Conversation.js";
import ConversationMember from "../models/ConversationMember.js";
import Message from "../models/Message.js";
import { authorizeConversationMember } from "../services/messagingAuthorizationService.js";
import { resolveMessagingRecipients } from "../services/messagingRecipientService.js";
import { createDirectConversation } from "../services/messagingConversationCreationService.js";
import { sendConversationMessage as sendMessage } from "../services/messagingMessageService.js";
import {
  editConversationMessage as editMessage,
  deleteConversationMessage as deleteMessage,
  markConversationMessagesRead as markRead,
} from "../services/messagingMessageLifecycleService.js";

const validId = mongoose.isValidObjectId;
const invalid = (res, message) => res.status(400).json({ success: false, message });
const hidden = (res) => res.status(404).json({ success: false, message: "Conversation not found" });

function statusForError(error) {
  if (["MESSAGING_INVALID_INPUT", "MESSAGING_INVALID_BODY", "MESSAGING_INVALID_CLIENT_ID", "MESSAGING_INVALID_TENANT", "MESSAGING_INVALID_PARTICIPANTS"].includes(error.code)) return 400;
  if (["MESSAGING_FORBIDDEN", "MESSAGING_POLICY_BLOCKED", "MESSAGING_RELATIONSHIP_NOT_ALLOWED",
    "MESSAGING_RECIPIENT_NOT_ALLOWED", "MESSAGING_STUDENT_CONTEXT_FORBIDDEN",
    "MESSAGING_STUDENT_CONTEXT_REQUIRED", "MESSAGING_RECIPIENT_INACTIVE", "MESSAGING_PARTICIPANT_INACTIVE",
    "MESSAGING_STAFF_INACTIVE", "MESSAGING_STUDENT_INACTIVE", "MESSAGING_TEACHER_ASSIGNMENT_INACTIVE",
    "MESSAGING_GUARDIAN_LINK_INACTIVE", "MESSAGING_STUDENT_ACCOUNT_MISMATCH", "MESSAGING_NO_RECIPIENTS",
    "MESSAGE_EDIT_FORBIDDEN", "MESSAGE_DELETE_FORBIDDEN"].includes(error.code)) return 403;
  if (["CONVERSATION_NOT_FOUND", "MESSAGE_NOT_FOUND"].includes(error.code)) return 404;
  if (["CONVERSATION_CLOSED", "MESSAGING_MEMBERSHIP_INACTIVE"].includes(error.code)) return 409;
  return null;
}

function handleError(error, req, res, next) {
  const status = statusForError(error);
  if (status) return res.status(status).json({ success: false, message: error.message, code: error.code });
  return next(error);
}

function actor(req) {
  return { tenantId: req.tenantId, userId: req.auth.userId, role: req.auth.role };
}

export const listUnifiedMessagingContacts = async (req, res, next) => {
  try {
    const data = await resolveMessagingRecipients({
      tenantId: req.tenantId, userId: req.auth.userId, role: req.auth.role,
    });
    return res.status(200).json({ success: true, data });
  } catch (error) { return handleError(error, req, res, next); }
};

export const createUnifiedConversation = async (req, res, next) => {
  try {
    const allowed = ["recipientUserId", "recipientRole", "studentId"];
    if (!req.body || typeof req.body !== "object" || Array.isArray(req.body)
      || Object.keys(req.body).some((key) => !allowed.includes(key))) {
      return invalid(res, "Provide only recipientUserId, recipientRole and studentId");
    }
    const { recipientUserId, recipientRole, studentId = null } = req.body;
    if (!validId(recipientUserId) || typeof recipientRole !== "string") {
      return invalid(res, "Select a valid recipient and role");
    }
    const created = await createDirectConversation({
      tenantId: req.tenantId, senderUserId: req.auth.userId, senderRole: req.auth.role,
      recipientUserId, recipientRole, studentId,
    });
    return res.status(created.created ? 201 : 200).json({
      success: true, data: { conversation: created.conversation, created: created.created },
    });
  } catch (error) { return handleError(error, req, res, next); }
};

export const listUnifiedConversations = async (req, res, next) => {
  try {
    const memberships = await ConversationMember.find({
      tenantId: req.tenantId, userId: req.auth.userId, status: "active",
    }).select("conversationId lastReadMessageId lastReadAt notificationPreference").lean();
    if (!memberships.length) return res.status(200).json({ success: true, data: [] });
    const membershipByConversation = new Map(memberships.map((item) => [String(item.conversationId), item]));
    const conversations = await Conversation.find({
      tenantId: req.tenantId, _id: { $in: memberships.map((item) => item.conversationId) },
    }).sort({ lastMessageAt: -1, updatedAt: -1, _id: -1 }).lean();
    const data = [];
    for (const conversation of conversations) {
      const membership = membershipByConversation.get(String(conversation._id));
      const authorized = await authorizeConversationMember({
        ...actor(req), conversation, allowClosed: true,
      });
      if (authorized) data.push({ ...conversation, membership });
    }
    // Apply the page cap only after authorization. Limiting the raw query can
    // allow stale/ineligible memberships to crowd valid conversations out.
    return res.status(200).json({ success: true, data: data.slice(0, 200) });
  } catch (error) { return next(error); }
};

export const listUnifiedMessages = async (req, res, next) => {
  try {
    const { conversationId } = req.params;
    if (!validId(conversationId)) return invalid(res, "Invalid conversation ID");
    const conversation = await Conversation.findOne({ _id: conversationId, tenantId: req.tenantId }).lean();
    if (!conversation || !await authorizeConversationMember({
      ...actor(req), conversation, allowClosed: true,
    })) return hidden(res);
    const before = req.query.before ? new Date(req.query.before) : null;
    const beforeId = req.query.beforeId || null;
    if ((before && Number.isNaN(before.getTime()))
      || (beforeId && (!before || !validId(beforeId)))) {
      return invalid(res, "Invalid message cursor");
    }
    const cursorFilter = before
      ? (beforeId
        ? { $or: [
          { createdAt: { $lt: before } },
          { createdAt: before, _id: { $lt: beforeId } },
        ] }
        : { createdAt: { $lt: before } })
      : {};
    const messages = await Message.find({
      tenantId: req.tenantId, conversationId,
      status: { $in: ["active", "edited", "deleted"] },
      ...cursorFilter,
    }).sort({ createdAt: -1, _id: -1 }).limit(100).lean();
    const chronological = messages.reverse();
    const data = chronological.map((message) => message.status === "deleted"
      ? { ...message, body: "", deleted: true }
      : message);
    const oldest = chronological[0];
    const nextCursor = messages.length === 100 && oldest
      ? { before: oldest.createdAt, beforeId: String(oldest._id) }
      : null;
    return res.status(200).json({ success: true, data, conversation, nextCursor });
  } catch (error) { return next(error); }
};

export const sendUnifiedMessage = async (req, res, next) => {
  try {
    if (!validId(req.params.conversationId)) return invalid(res, "Invalid conversation ID");
    if (!req.body || typeof req.body !== "object" || Array.isArray(req.body)
      || Object.keys(req.body).some((key) => !["body", "clientMessageId"].includes(key))) {
      return invalid(res, "Provide only body and clientMessageId");
    }
    const result = await sendMessage({
      ...actor(req), conversationId: req.params.conversationId,
      body: req.body.body, clientMessageId: req.body.clientMessageId ?? null,
    });
    return res.status(result.created ? 201 : 200).json({ success: true, data: result.message, created: result.created });
  } catch (error) { return handleError(error, req, res, next); }
};

export const editUnifiedMessage = async (req, res, next) => {
  try {
    if (!validId(req.params.conversationId) || !validId(req.params.messageId)) return invalid(res, "Invalid conversation or message ID");
    if (!req.body || typeof req.body !== "object" || Array.isArray(req.body)
      || Object.keys(req.body).some((key) => key !== "body")) return invalid(res, "Provide only body");
    const data = await editMessage({
      ...actor(req), conversationId: req.params.conversationId,
      messageId: req.params.messageId, body: req.body.body,
    });
    return res.status(200).json({ success: true, data });
  } catch (error) { return handleError(error, req, res, next); }
};

export const deleteUnifiedMessage = async (req, res, next) => {
  try {
    if (!validId(req.params.conversationId) || !validId(req.params.messageId)) return invalid(res, "Invalid conversation or message ID");
    if (req.body && Object.keys(req.body).length) return invalid(res, "Deleting a message does not accept a request body");
    const data = await deleteMessage({
      ...actor(req), conversationId: req.params.conversationId, messageId: req.params.messageId,
    });
    return res.status(200).json({ success: true, data });
  } catch (error) { return handleError(error, req, res, next); }
};

export const markUnifiedConversationRead = async (req, res, next) => {
  try {
    if (!validId(req.params.conversationId)) return invalid(res, "Invalid conversation ID");
    if (req.body && Object.keys(req.body).length) return invalid(res, "Marking read does not accept a request body");
    const data = await markRead({ ...actor(req), conversationId: req.params.conversationId });
    return res.status(200).json({ success: true, data });
  } catch (error) { return handleError(error, req, res, next); }
};
