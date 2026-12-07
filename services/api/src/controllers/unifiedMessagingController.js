import mongoose from "mongoose";

import Conversation from "../models/Conversation.js";
import Message from "../models/Message.js";
import ConversationMember from "../models/ConversationMember.js";
import Student from "../models/Student.js";
import { authorizeConversationMember, getConversationPolicy } from "../services/messagingAuthorizationService.js";
import { resolveMessagingRecipients, resolveTeacherAssignedStudentGroups } from "../services/messagingRecipientService.js";
import { createDirectConversation } from "../services/messagingConversationCreationService.js";
import {
  createGroupConversation, inviteGroupMember, respondToGroupInvitation,
  changeGroupMembership, setGroupStatus,
} from "../services/messagingGroupLifecycleService.js";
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
    "MESSAGING_STUDENT_CONTEXT_REQUIRED", "MESSAGING_REPLIES_DISABLED", "MESSAGING_RECIPIENT_INACTIVE", "MESSAGING_PARTICIPANT_INACTIVE",
    "MESSAGING_STAFF_INACTIVE", "MESSAGING_STUDENT_INACTIVE", "MESSAGING_TEACHER_ASSIGNMENT_INACTIVE",
    "MESSAGING_GUARDIAN_LINK_INACTIVE", "MESSAGING_STUDENT_ACCOUNT_MISMATCH", "MESSAGING_NO_RECIPIENTS",
    "MESSAGE_EDIT_FORBIDDEN", "MESSAGE_DELETE_FORBIDDEN"].includes(error.code)) return 403;
  if (["CONVERSATION_NOT_FOUND", "MESSAGE_NOT_FOUND", "MESSAGING_REPLY_TARGET_NOT_FOUND"].includes(error.code)) return 404;
  if (["CONVERSATION_CLOSED", "MESSAGING_MEMBERSHIP_INACTIVE", "MESSAGING_MEMBERSHIP_CONFLICT", "MESSAGING_MEMBERSHIP_NOT_FOUND", "MESSAGING_OWNER_TRANSFER_REQUIRED", "MESSAGING_CONVERSATION_MUST_BE_CLOSED", "MESSAGING_ATTACHMENT_NOT_READY"].includes(error.code)) return 409;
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
    const recipients = await resolveMessagingRecipients({
      tenantId: req.tenantId, userId: req.auth.userId, role: req.auth.role,
    });
    const studentIds = [...new Set(recipients.flatMap((recipient) => recipient.studentIds || []).map(String))];
    const students = studentIds.length ? await Student.find({
      tenantId: req.tenantId, _id: { $in: studentIds },
    }).select("_id firstName lastName").lean() : [];
    const studentsById = new Map(students.map((student) => [String(student._id), student]));
    const data = recipients.map((recipient) => ({
      ...recipient,
      students: (recipient.studentIds || []).map((studentId) => studentsById.get(String(studentId))).filter(Boolean),
    }));
    const assignedStudentGroups = req.auth.role === "teacher"
      ? await resolveTeacherAssignedStudentGroups({ tenantId: req.tenantId, userId: req.auth.userId, role: req.auth.role })
      : [];
    const messagingPolicy = await getConversationPolicy(req.tenantId);
    return res.status(200).json({
      success: true, data, assignedStudentGroups,
      classGroupMessagingEnabled: messagingPolicy?.classGroupMessagingEnabled === true,
    });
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

const INBOX_PAGE_SIZE = 50;
const INBOX_SCAN_LIMIT = 250;

function encodeInboxCursor(conversation) {
  return Buffer.from(JSON.stringify({
    lastMessageAt: conversation.lastMessageAt ? new Date(conversation.lastMessageAt).toISOString() : null,
    updatedAt: new Date(conversation.updatedAt).toISOString(),
    id: String(conversation._id),
  })).toString("base64url");
}

function decodeInboxCursor(value) {
  if (!value) return null;
  if (typeof value !== "string" || value.length > 512) return false;
  try {
    const parsed = JSON.parse(Buffer.from(value, "base64url").toString("utf8"));
    const updatedAt = new Date(parsed.updatedAt);
    const lastMessageAt = parsed.lastMessageAt === null ? null : new Date(parsed.lastMessageAt);
    if (!validId(parsed.id) || Number.isNaN(updatedAt.getTime())
      || (lastMessageAt !== null && Number.isNaN(lastMessageAt.getTime()))) return false;
    return { id: parsed.id, updatedAt, lastMessageAt };
  } catch {
    return false;
  }
}

function inboxCursorMatch(cursor) {
  const tieBreak = [
    { lastMessageAt: cursor.lastMessageAt, updatedAt: { $lt: cursor.updatedAt } },
    { lastMessageAt: cursor.lastMessageAt, updatedAt: cursor.updatedAt, _id: { $lt: new mongoose.Types.ObjectId(cursor.id) } },
  ];
  if (cursor.lastMessageAt === null) {
    return { $or: tieBreak };
  }
  return { $or: [
    { lastMessageAt: { $lt: cursor.lastMessageAt } },
    ...tieBreak,
    { lastMessageAt: null },
  ] };
}

export const listUnifiedInvitations = async (req, res, next) => {
  try {
    const data = await ConversationMember.find({
      tenantId: req.tenantId, userId: req.auth.userId,
      roleAtJoin: req.auth.role, status: "invited",
    }).select("conversationId invitedBy createdAt roleAtJoin")
      .sort({ createdAt: -1, _id: -1 }).limit(50)
      .populate({ path: "conversationId", select: "title type description status contextType contextId" })
      .lean();
    return res.status(200).json({
      success: true,
      data: data.filter((item) => item.conversationId?.status === "open"),
    });
  } catch (error) { return next(error); }
};

export const listUnifiedConversations = async (req, res, next) => {
  try {
    const cursor = decodeInboxCursor(req.query?.cursor);
    if (cursor === false) return invalid(res, "Invalid inbox cursor");

    const pipeline = [
      { $match: { tenantId: new mongoose.Types.ObjectId(req.tenantId), ...(cursor ? inboxCursorMatch(cursor) : {}) } },
      { $sort: { lastMessageAt: -1, updatedAt: -1, _id: -1 } },
      // Bound the database candidate scan before joining memberships. The
      // cursor advances over stale/ineligible candidates, so they cannot
      // repeatedly crowd out later active conversations.
      { $limit: INBOX_SCAN_LIMIT + 1 },
      {
        $lookup: {
          from: "conversationmembers",
          let: { conversationId: "$_id", tenant: "$tenantId" },
          pipeline: [
            { $match: { $expr: { $and: [
              { $eq: ["$conversationId", "$$conversationId"] },
              { $eq: ["$tenantId", "$$tenant"] },
              { $eq: ["$userId", new mongoose.Types.ObjectId(req.auth.userId)] },
              { $eq: ["$status", "active"] },
            ] } } },
            { $project: { conversationId: 1, userId: 1, lastReadMessageId: 1, lastReadAt: 1, notificationPreference: 1, memberType: 1 } },
            { $limit: 1 },
          ],
          as: "membership",
        },
      },
      {
        $lookup: {
          from: "conversationmembers",
          let: { conversationId: "$_id", tenant: "$tenantId" },
          pipeline: [
            { $match: { $expr: { $and: [
              { $eq: ["$conversationId", "$$conversationId"] },
              { $eq: ["$tenantId", "$$tenant"] },
              { $ne: ["$userId", new mongoose.Types.ObjectId(req.auth.userId)] },
              { $eq: ["$status", "active"] },
            ] } } },
            { $project: { userId: 1, roleAtJoin: 1 } },
            { $limit: 1 },
          ],
          as: "counterpartMembership",
        },
      },
      {
        $lookup: {
          from: "users",
          let: { counterpartUserId: { $arrayElemAt: ["$counterpartMembership.userId", 0] }, tenant: "$tenantId" },
          pipeline: [
            { $match: { $expr: { $and: [
              { $eq: ["$_id", "$$counterpartUserId"] },
              { $eq: ["$tenantId", "$$tenant"] },
              { $eq: ["$status", "active"] },
            ] } } },
            { $project: { _id: 1, firstName: 1, lastName: 1, role: 1 } },
            { $limit: 1 },
          ],
          as: "counterpartUser",
        },
      },
      { $addFields: { counterpart: { $arrayElemAt: ["$counterpartUser", 0] } } },
      { $project: { counterpartMembership: 0, counterpartUser: 0 } },
    ];
    const candidates = await Conversation.aggregate(pipeline);
    const scan = candidates.slice(0, INBOX_SCAN_LIMIT);
    const data = [];
    let scanned = 0;
    for (const conversation of scan) {
      scanned += 1;
      const membership = conversation.membership?.[0];
      if (!membership) continue;
      delete conversation.membership;
      const authorized = await authorizeConversationMember({
        ...actor(req), conversation, allowClosed: true,
      });
      if (authorized) data.push({ ...conversation, membership });
      if (data.length >= INBOX_PAGE_SIZE) break;
    }

    const hasMore = scanned < candidates.length || candidates.length > INBOX_SCAN_LIMIT;
    const lastScanned = scanned ? scan[scanned - 1] : null;
    const nextCursor = hasMore && lastScanned ? encodeInboxCursor(lastScanned) : null;
    return res.status(200).json({ success: true, data, nextCursor, hasMore });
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
      || Object.keys(req.body).some((key) => !["body", "clientMessageId", "replyToMessageId", "attachmentIds"].includes(key))) {
      return invalid(res, "Provide only body, clientMessageId, replyToMessageId and attachmentIds");
    }
    const result = await sendMessage({
      tenantId: req.tenantId, senderUserId: req.auth.userId, senderRole: req.auth.role,
      conversationId: req.params.conversationId,
      body: req.body.body, clientMessageId: req.body.clientMessageId ?? null,
      replyToMessageId: req.body.replyToMessageId ?? null,
      attachmentIds: req.body.attachmentIds ?? [],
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

export const createUnifiedGroup = async (req, res, next) => {
  try {
    const allowed = ["type", "title", "description", "memberIds", "contextId", "contextType", "deliveryMode"];
    if (!req.body || typeof req.body !== "object" || Array.isArray(req.body)
      || Object.keys(req.body).some((key) => !allowed.includes(key))) return invalid(res, "Invalid group fields");
    const data = await createGroupConversation({ ...actor(req), ...req.body });
    return res.status(201).json({ success: true, data });
  } catch (error) { return handleError(error, req, res, next); }
};

export const inviteUnifiedGroupMember = async (req, res, next) => {
  try {
    if (!validId(req.params.conversationId) || !req.body
      || Object.keys(req.body).some((key) => !["targetUserId", "targetRole"].includes(key))
      || !validId(req.body.targetUserId) || typeof req.body.targetRole !== "string") return invalid(res, "Invalid invitation details");
    const data = await inviteGroupMember({ ...actor(req), conversationId: req.params.conversationId, ...req.body });
    return res.status(data.created ? 201 : 200).json({ success: true, data });
  } catch (error) { return handleError(error, req, res, next); }
};

export const respondUnifiedGroupInvitation = async (req, res, next) => {
  try {
    if (!validId(req.params.conversationId) || !req.body
      || Object.keys(req.body).length !== 1 || typeof req.body.accept !== "boolean") return invalid(res, "Provide an accept boolean");
    const data = await respondToGroupInvitation({ ...actor(req), conversationId: req.params.conversationId, accept: req.body.accept });
    return res.status(200).json({ success: true, data });
  } catch (error) { return handleError(error, req, res, next); }
};

export const changeUnifiedGroupMembership = async (req, res, next) => {
  try {
    if (!validId(req.params.conversationId) || !req.body
      || Object.keys(req.body).some((key) => !["targetUserId", "action"].includes(key))
      || typeof req.body.action !== "string") return invalid(res, "Invalid membership action");
    const data = await changeGroupMembership({ ...actor(req), conversationId: req.params.conversationId, ...req.body });
    return res.status(200).json({ success: true, data });
  } catch (error) { return handleError(error, req, res, next); }
};

export const changeUnifiedGroupStatus = async (req, res, next) => {
  try {
    if (!validId(req.params.conversationId) || !req.body
      || Object.keys(req.body).length !== 1 || typeof req.body.action !== "string") return invalid(res, "Provide a conversation action");
    const data = await setGroupStatus({ ...actor(req), conversationId: req.params.conversationId, action: req.body.action });
    return res.status(200).json({ success: true, data });
  } catch (error) { return handleError(error, req, res, next); }
};

export const listUnifiedGroupMembers = async (req, res, next) => {
  try {
    const { conversationId } = req.params;
    if (!validId(conversationId)) return invalid(res, "Invalid conversation ID");
    const conversation = await Conversation.findOne({ _id: conversationId, tenantId: req.tenantId }).lean();
    if (!conversation || !["staff_group", "class_group"].includes(conversation.type)
      || !await authorizeConversationMember({ ...actor(req), conversation, allowClosed: true })) return hidden(res);
    const data = await ConversationMember.find({
      tenantId: req.tenantId, conversationId,
      status: { $in: ["active", "invited"] },
    }).select("userId roleAtJoin memberType status joinedAt invitedBy")
      .populate({ path: "userId", select: "firstName lastName role status" })
      .sort({ status: 1, joinedAt: 1, _id: 1 }).lean();
    return res.status(200).json({ success: true, data: data.filter((item) => item.userId) });
  } catch (error) { return handleError(error, req, res, next); }
};
