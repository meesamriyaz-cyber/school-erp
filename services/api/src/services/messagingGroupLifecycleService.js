import { randomUUID } from "node:crypto";
import mongoose from "mongoose";

import Conversation from "../models/Conversation.js";
import ConversationMember from "../models/ConversationMember.js";
import MessageEventOutbox from "../models/MessageEventOutbox.js";
import MessagingAuditLog from "../models/MessagingAuditLog.js";
import User from "../models/User.js";
import Student from "../models/Student.js";
import Enrollment from "../models/Enrollment.js";
import TeacherAssignment from "../models/TeacherAssignment.js";
import SchoolClass from "../models/SchoolClass.js";
import { getConversationPolicy, isRoleAllowedForConversation, authorizeConversationMember } from "./messagingAuthorizationService.js";
import { resolveMessagingRecipients } from "./messagingRecipientService.js";

const GROUP_TYPES = new Set(["group", "staff_group", "class_group", "parent_group"]);
const sameId = (a, b) => String(a || "") === String(b || "");
const validId = mongoose.isValidObjectId;
const fail = (code, message) => Object.assign(new Error(message), { code });
const query = (value, session) => value.session(session);

function assertActor(input) {
  if (![input.tenantId, input.userId].every(validId) || !input.role || input.role === "platform_admin") {
    throw fail("MESSAGING_INVALID_INPUT", "A valid school actor is required");
  }
}

async function loadOpenConversation({ tenantId, conversationId, session }) {
  const conversation = await query(Conversation.findOne({
    _id: conversationId, tenantId,
  }), session).lean();
  if (!conversation) throw fail("CONVERSATION_NOT_FOUND", "Conversation not found");
  return conversation;
}

async function assertManager({ tenantId, userId, role, conversation, session }) {
  const membership = await query(ConversationMember.findOne({
    tenantId, conversationId: conversation._id, userId, roleAtJoin: role, status: "active",
  }), session).lean();
  const allowed = membership && await authorizeConversationMember({
    tenantId, userId, role, conversation, allowClosed: false, session,
  });
  if (!allowed || !["owner", "moderator"].includes(membership.memberType)) {
    throw fail("MESSAGING_FORBIDDEN", "Only an active group owner or moderator can manage membership");
  }
  return membership;
}

async function assertClassGroupParticipant({ tenantId, userId, role, conversation, session }) {
  if (conversation.type !== "class_group") return;
  if (!validId(conversation.contextId) || !["teacher", "student"].includes(role)) {
    throw fail("MESSAGING_RELATIONSHIP_NOT_ALLOWED", "Class groups require a teacher or student in the selected class");
  }
  const schoolClass = await query(SchoolClass.findOne({
    _id: conversation.contextId, tenantId, status: "active",
  }), session).select("_id academicYearId").lean();
  if (!schoolClass) throw fail("MESSAGING_RELATIONSHIP_NOT_ALLOWED", "The selected class is not active in this school");
  if (role === "student") {
    const student = await query(Student.findOne({
      tenantId, userId, status: "active",
    }), session).select("_id").lean();
    const enrollment = student && await query(Enrollment.findOne({
      tenantId, studentId: student._id, classId: schoolClass._id,
      academicYearId: schoolClass.academicYearId, status: "active",
    }), session).select("_id").lean();
    if (!enrollment) throw fail("MESSAGING_RELATIONSHIP_NOT_ALLOWED", "Student is not actively enrolled in this class");
    return;
  }
  const assignment = await query(TeacherAssignment.findOne({
    tenantId, teacherId: userId, classId: schoolClass._id,
    academicYearId: schoolClass.academicYearId, status: "active",
  }), session).select("_id").lean();
  if (!assignment) throw fail("MESSAGING_RELATIONSHIP_NOT_ALLOWED", "Teacher has no active assignment to this class");
}

async function assertEligibleInvitee({ tenantId, actorUserId, actorRole, targetUserId, targetRole, conversation, session }) {
  const target = await query(User.findOne({
    _id: targetUserId, tenantId, role: targetRole, status: "active",
  }), session).select("_id role").lean();
  await assertClassGroupParticipant({ tenantId, userId: actorUserId, role: actorRole, conversation, session });
  await assertClassGroupParticipant({ tenantId, userId: targetUserId, role: targetRole, conversation, session });
  if (!target || !isRoleAllowedForConversation({
    conversationType: conversation.type, role: targetRole, policy: await getConversationPolicy(tenantId, session) || {},
  })) throw fail("MESSAGING_RECIPIENT_INACTIVE", "The selected participant is not eligible for this group");
  const [actorRecipients, targetRecipients] = await Promise.all([
    resolveMessagingRecipients({ tenantId, userId: actorUserId, role: actorRole }),
    resolveMessagingRecipients({ tenantId, userId: targetUserId, role: targetRole }),
  ]);
  const actorCanReachTarget = actorRecipients.some((item) => sameId(item.userId, targetUserId) && item.role === targetRole);
  const targetCanReachActor = targetRecipients.some((item) => sameId(item.userId, actorUserId) && item.role === actorRole);
  if (!actorCanReachTarget || !targetCanReachActor) {
    throw fail("MESSAGING_RELATIONSHIP_NOT_ALLOWED", "The participants do not have a current reciprocal messaging relationship");
  }
  return target;
}

async function appendEvent({ tenantId, conversationId, eventType, eventId, payload, session }) {
  await MessageEventOutbox.create([{
    tenantId, conversationId, eventType, eventId, payload,
  }], { session });
}

async function appendAudit({ tenantId, conversationId, actorUserId, actorRole, targetUserId = null, action, previousValue = null, newValue = null, session }) {
  await MessagingAuditLog.create([{
    tenantId, conversationId, actorUserId, actorRole, targetUserId,
    action, previousValue, newValue,
  }], { session });
}

export async function createGroupConversation({
  tenantId, userId, role, type = "staff_group", title, description = "", memberIds = [], contextId = null,
}) {
  assertActor({ tenantId, userId, role });
  if (!GROUP_TYPES.has(type) || !Array.isArray(memberIds) || memberIds.length > 49
    || typeof title !== "string" || !title.trim() || title.trim().length > 160
    || typeof description !== "string" || description.length > 1000) {
    throw fail("MESSAGING_INVALID_INPUT", "Provide a supported group type, title, description and at most 49 initial members");
  }
  if (type === "class_group" && !validId(contextId)) throw fail("MESSAGING_INVALID_INPUT", "Class groups require a valid class context");
  if (type !== "class_group" && contextId != null) throw fail("MESSAGING_INVALID_INPUT", "Only class groups accept a class context");
  const policy = await getConversationPolicy(tenantId);
  if (!policy || policy.messagingEnabled === false
    || !isRoleAllowedForConversation({ conversationType: type, role, policy })) {
    throw fail("MESSAGING_POLICY_BLOCKED", "School policy does not allow this group type");
  }
  const normalizedIds = [...new Set(memberIds.map(String))];
  if (normalizedIds.some((id) => !validId(id) || sameId(id, userId))) {
    throw fail("MESSAGING_INVALID_INPUT", "Initial members must be valid users other than the creator");
  }
  const session = await mongoose.startSession();
  let result;
  try {
    await session.withTransaction(async () => {
      const actor = await query(User.findOne({ _id: userId, tenantId, role, status: "active" }), session).select("_id").lean();
      if (!actor) throw fail("MESSAGING_PARTICIPANT_INACTIVE", "The group creator is no longer active");
      await assertClassGroupParticipant({ tenantId, userId, role, conversation: { type, contextId }, session });
      const participants = [];
      for (const targetId of normalizedIds) {
        const target = await query(User.findOne({ _id: targetId, tenantId, status: "active" }), session).select("_id role").lean();
        if (!target) throw fail("MESSAGING_RECIPIENT_INACTIVE", "An initial member is no longer active");
        await assertEligibleInvitee({ tenantId, actorUserId: userId, actorRole: role, targetUserId: targetId, targetRole: target.role, conversation: { type, contextId }, session });
        participants.push(target);
      }
      const [conversation] = await Conversation.create([{
        tenantId, type, title: title.trim(), description: description.trim(),
        contextType: type === "class_group" ? "class" : "none", contextId: type === "class_group" ? contextId : null, createdBy: userId, memberCount: 1,
      }], { session });
      await ConversationMember.create([{
        tenantId, conversationId: conversation._id, userId,
        roleAtJoin: role, memberType: "owner", status: "active", joinedAt: new Date(),
      }], { session });
      for (const target of participants) {
        await ConversationMember.create([{
          tenantId, conversationId: conversation._id, userId: target._id,
          roleAtJoin: target.role, memberType: "member", status: "invited", invitedBy: userId,
        }], { session });
      }
      await appendAudit({ tenantId, conversationId: conversation._id, actorUserId: userId, actorRole: role, action: "group.created", newValue: type, session });
      result = { conversation: conversation.toObject(), invitedCount: participants.length };
    });
  } finally {
    await session.endSession();
  }
  return result;
}

export async function inviteGroupMember({ tenantId, conversationId, userId, role, targetUserId, targetRole }) {
  assertActor({ tenantId, userId, role });
  if (![conversationId, targetUserId].every(validId) || typeof targetRole !== "string") throw fail("MESSAGING_INVALID_INPUT", "A valid target user and conversation are required");
  const session = await mongoose.startSession();
  let result;
  try {
    await session.withTransaction(async () => {
      const conversation = await loadOpenConversation({ tenantId, conversationId, session });
      if (conversation.status !== "open") throw fail("MESSAGING_CONVERSATION_MUST_BE_CLOSED", "The group is not open for membership changes");
      await assertManager({ tenantId, userId, role, conversation, session });
      if (!GROUP_TYPES.has(conversation.type)) throw fail("MESSAGING_INVALID_INPUT", "Membership changes are supported only for group conversations");
      await assertEligibleInvitee({ tenantId, actorUserId: userId, actorRole: role, targetUserId, targetRole, conversation, session });
      const existing = await query(ConversationMember.findOne({
        tenantId, conversationId, userId: targetUserId,
      }), session).lean();
      if (existing?.status === "invited") { result = { membership: existing, created: false }; return; }
      if (existing?.status === "active" || existing?.status === "blocked") {
        throw fail("MESSAGING_MEMBERSHIP_CONFLICT", "This user is already active or blocked in the group");
      }
      if (existing && existing.roleAtJoin !== targetRole) {
        throw fail("MESSAGING_MEMBERSHIP_CONFLICT", "The participant's school role changed; an existing membership cannot be rewritten");
      }
      if (existing && !["left", "removed"].includes(existing.status)) {
        throw fail("MESSAGING_MEMBERSHIP_CONFLICT", "This membership cannot be invited from its current state");
      }
      if (existing) {
        await query(ConversationMember.updateOne({
          _id: existing._id, tenantId, status: existing.status,
        }, {
          $set: { status: "invited", invitedBy: userId, memberType: "member", leftAt: null, removedAt: null, removedBy: null, joinedAt: null },
        }), session);
        await appendAudit({ tenantId, conversationId, actorUserId: userId, actorRole: role, targetUserId, action: "member.invited", previousValue: existing.status, newValue: "invited", session });
        result = { membership: { ...existing, status: "invited", invitedBy: userId }, created: true };
      } else {
        const [membership] = await ConversationMember.create([{
          tenantId, conversationId, userId: targetUserId, roleAtJoin: targetRole,
          memberType: "member", status: "invited", invitedBy: userId,
        }], { session });
        await appendAudit({ tenantId, conversationId, actorUserId: userId, actorRole: role, targetUserId, action: "member.invited", newValue: "invited", session });
        result = { membership: membership.toObject(), created: true };
      }
    });
  } finally { await session.endSession(); }
  return result;
}

export async function respondToGroupInvitation({ tenantId, conversationId, userId, role, accept }) {
  assertActor({ tenantId, userId, role });
  if (!validId(conversationId) || typeof accept !== "boolean") throw fail("MESSAGING_INVALID_INPUT", "A valid conversation and invitation response are required");
  const session = await mongoose.startSession();
  let result;
  try {
    await session.withTransaction(async () => {
      const conversation = await loadOpenConversation({ tenantId, conversationId, session });
      if (conversation.status !== "open") throw fail("MESSAGING_CONVERSATION_MUST_BE_CLOSED", "The group is not open for invitation responses");
      const membership = await query(ConversationMember.findOne({
        tenantId, conversationId, userId, roleAtJoin: role,
      }), session).lean();
      if (!membership) throw fail("MESSAGING_FORBIDDEN", "Invitation not found");
      if (membership.status === (accept ? "active" : "left")) { result = { status: membership.status, changed: false }; return; }
      if (membership.status !== "invited") throw fail("MESSAGING_MEMBERSHIP_CONFLICT", "This invitation is no longer pending");
      const inviter = membership.invitedBy
        ? await query(User.findOne({ _id: membership.invitedBy, tenantId, status: "active" }), session).select("_id role").lean()
        : null;
      if (accept && (!inviter || !await assertEligibleInvitee({
        tenantId, actorUserId: inviter._id, actorRole: inviter.role,
        targetUserId: userId, targetRole: role, conversation, session,
      }))) throw fail("MESSAGING_RECIPIENT_INACTIVE", "You are no longer eligible to join this group");
      const nextStatus = accept ? "active" : "left";
      const changed = await query(ConversationMember.updateOne({
        _id: membership._id, tenantId, status: "invited",
      }, {
        $set: accept ? { status: "active", joinedAt: new Date() } : { status: "left", leftAt: new Date() },
      }), session);
      if (changed.modifiedCount !== 1) throw fail("MESSAGING_MEMBERSHIP_CONFLICT", "Invitation changed concurrently");
      if (accept) {
        const countUpdate = await query(Conversation.updateOne(
          { _id: conversationId, tenantId, status: "open" },
          { $inc: { memberCount: 1 } },
        ), session);
        if (countUpdate.modifiedCount !== 1) throw fail("MESSAGING_MEMBERSHIP_CONFLICT", "Group member count could not be updated");
      }
      await appendEvent({
        tenantId, conversationId, eventType: accept ? "member.added" : "member.removed",
        eventId: `membership:${membership._id}:${nextStatus}:${randomUUID()}`,
        payload: { userId: String(userId), role, actorUserId: String(userId), action: accept ? "accepted_invitation" : "declined_invitation" },
        session,
      });
      await appendAudit({ tenantId, conversationId, actorUserId: userId, actorRole: role, targetUserId: userId, action: accept ? "member.invitation_accepted" : "member.invitation_declined", previousValue: "invited", newValue: nextStatus, session });
      result = { status: nextStatus, changed: true };
    });
  } finally { await session.endSession(); }
  return result;
}

export async function changeGroupMembership({ tenantId, conversationId, userId, role, targetUserId = null, action }) {
  assertActor({ tenantId, userId, role });
  if (!validId(conversationId) || !["leave", "remove", "block", "promote", "demote"].includes(action)
    || (targetUserId && !validId(targetUserId))) throw fail("MESSAGING_INVALID_INPUT", "Invalid membership transition");
  const session = await mongoose.startSession();
  let result;
  try {
    await session.withTransaction(async () => {
      const conversation = await loadOpenConversation({ tenantId, conversationId, session });
      if (conversation.status !== "open") throw fail("MESSAGING_CONVERSATION_MUST_BE_CLOSED", "The group is not open for membership changes");
      const actorMembership = await query(ConversationMember.findOne({
        tenantId, conversationId, userId, roleAtJoin: role, status: "active",
      }), session).lean();
      if (!actorMembership || !await authorizeConversationMember({ tenantId, userId, role, conversation, allowClosed: false, session })) throw fail("MESSAGING_FORBIDDEN", "Active group membership is required");
      const targetId = action === "leave" ? userId : targetUserId;
      if (!targetId) throw fail("MESSAGING_INVALID_INPUT", "A target member is required");
      const managerAction = action !== "leave";
      if (managerAction && !["owner", "moderator"].includes(actorMembership.memberType)) throw fail("MESSAGING_FORBIDDEN", "Only owners and moderators can manage group members");
      const target = await query(ConversationMember.findOne({ tenantId, conversationId, userId: targetId }), session).lean();
      if (!target) throw fail("MESSAGING_MEMBERSHIP_NOT_FOUND", "Group member not found");
      if (action === "promote" || action === "demote") {
        if (actorMembership.memberType !== "owner" || sameId(target.userId, userId)) throw fail("MESSAGING_FORBIDDEN", "Only the owner can change another member's moderator role");
        if (target.status !== "active") throw fail("MESSAGING_MEMBERSHIP_CONFLICT", "Only active members can be moderators");
        const memberType = action === "promote" ? "moderator" : "member";
        if (target.memberType === memberType) { result = { changed: false, memberType }; return; }
        await query(ConversationMember.updateOne({ _id: target._id, tenantId, status: "active" }, { $set: { memberType } }), session);
        await appendAudit({ tenantId, conversationId, actorUserId: userId, actorRole: role, targetUserId, action: action === "promote" ? "member.promoted" : "member.demoted", previousValue: target.memberType, newValue: memberType, session });
        result = { changed: true, memberType };
        return;
      }
      if (target.memberType === "owner" && action !== "leave") throw fail("MESSAGING_OWNER_TRANSFER_REQUIRED", "Transfer ownership before removing or blocking the owner");
      if (action === "remove" && actorMembership.memberType === "moderator"
        && !["member"].includes(target.memberType)) throw fail("MESSAGING_FORBIDDEN", "Moderators cannot remove the owner or another moderator");
      if (action === "leave" && target.memberType === "owner") throw fail("MESSAGING_OWNER_TRANSFER_REQUIRED", "Transfer ownership before leaving the group");
      if (target.status !== "active" && !(action === "block" && target.status !== "blocked")) throw fail("MESSAGING_MEMBERSHIP_CONFLICT", "Only active members can be removed or leave");
      const nextStatus = action === "leave" ? "left" : action === "block" ? "blocked" : "removed";
      const update = await query(ConversationMember.updateOne({
        _id: target._id, tenantId, status: "active",
      }, {
        $set: {
          status: nextStatus,
          ...(nextStatus === "left" ? { leftAt: new Date() } : { removedAt: new Date(), removedBy: userId }),
        },
      }), session);
      if (update.modifiedCount !== 1) throw fail("MESSAGING_MEMBERSHIP_CONFLICT", "Membership changed concurrently");
      const countUpdate = await query(Conversation.updateOne({
        _id: conversationId, tenantId, status: "open", memberCount: { $gt: 0 },
      }, { $inc: { memberCount: -1 } }), session);
      if (countUpdate.modifiedCount !== 1) throw fail("MESSAGING_MEMBERSHIP_CONFLICT", "Group member count changed concurrently");
      await appendEvent({
        tenantId, conversationId, eventType: "member.removed",
        eventId: `membership:${target._id}:${nextStatus}:${randomUUID()}`,
        payload: { userId: String(targetId), role: target.roleAtJoin, actorUserId: String(userId), action: nextStatus },
        session,
      });
      await appendAudit({ tenantId, conversationId, actorUserId: userId, actorRole: role, targetUserId: targetId, action: nextStatus === "left" ? "member.left" : nextStatus === "blocked" ? "member.blocked" : "member.removed", previousValue: "active", newValue: nextStatus, session });
      result = { changed: true, status: nextStatus };
    });
  } finally { await session.endSession(); }
  return result;
}

export async function setGroupStatus({ tenantId, conversationId, userId, role, action }) {
  assertActor({ tenantId, userId, role });
  if (!validId(conversationId) || !["close", "archive", "reopen"].includes(action)) throw fail("MESSAGING_INVALID_INPUT", "Invalid conversation action");
  const session = await mongoose.startSession();
  let result;
  try {
    await session.withTransaction(async () => {
      const conversation = await loadOpenConversation({ tenantId, conversationId, session });
      const membership = await query(ConversationMember.findOne({
        tenantId, conversationId, userId, roleAtJoin: role, status: "active",
      }), session).lean();
      if (!membership || !await authorizeConversationMember({ tenantId, userId, role, conversation, allowClosed: true, session })
        || (membership.memberType !== "owner" && !["school_admin", "principal"].includes(role))) {
        throw fail("MESSAGING_FORBIDDEN", "Only the group owner or school administrator can change group status");
      }
      if (!GROUP_TYPES.has(conversation.type)) throw fail("MESSAGING_INVALID_INPUT", "Only groups support this action");
      if (action === "close") {
        if (conversation.status === "closed") { result = { changed: false, status: "closed" }; return; }
        await query(Conversation.updateOne({ _id: conversationId, tenantId, status: "open" }, {
          $set: { status: "closed", closedAt: new Date(), closedBy: userId },
        }), session);
        await appendEvent({ tenantId, conversationId, eventType: "conversation.closed", eventId: `conversation:${conversationId}:closed:${randomUUID()}`, payload: { actorUserId: String(userId) }, session });
        await appendAudit({ tenantId, conversationId, actorUserId: userId, actorRole: role, action: "conversation.closed", previousValue: "open", newValue: "closed", session });
        result = { changed: true, status: "closed" };
      } else if (action === "archive") {
        if (conversation.status !== "closed") throw fail("MESSAGING_CONVERSATION_MUST_BE_CLOSED", "Close the group before archiving it");
        await query(Conversation.updateOne({ _id: conversationId, tenantId, status: "closed" }, { $set: { archivedAt: new Date(), archivedBy: userId } }), session);
        await appendAudit({ tenantId, conversationId, actorUserId: userId, actorRole: role, action: "conversation.archived", previousValue: "closed", newValue: "archived", session });
        result = { changed: true, status: "archived" };
      } else {
        if (conversation.status !== "closed" || conversation.archivedAt) throw fail("MESSAGING_MEMBERSHIP_CONFLICT", "Only a closed, unarchived group can be reopened");
        await query(Conversation.updateOne({ _id: conversationId, tenantId, status: "closed", archivedAt: null }, {
          $set: { status: "open" }, $unset: { closedAt: 1, closedBy: 1 },
        }), session);
        await appendAudit({ tenantId, conversationId, actorUserId: userId, actorRole: role, action: "conversation.reopened", previousValue: "closed", newValue: "open", session });
        result = { changed: true, status: "open" };
      }
    });
  } finally { await session.endSession(); }
  return result;
}
