import { randomUUID } from "node:crypto";
import mongoose from "mongoose";

import Conversation from "../models/Conversation.js";
import ConversationMember from "../models/ConversationMember.js";
import MessageEventOutbox from "../models/MessageEventOutbox.js";
import MessagingAuditLog from "../models/MessagingAuditLog.js";
import User from "../models/User.js";
import Staff from "../models/Staff.js";
import Enrollment from "../models/Enrollment.js";
import Student from "../models/Student.js";
import SchoolClass from "../models/SchoolClass.js";

import { getConversationPolicy, isRoleAllowedForConversation, authorizeConversationMember, assertClassGroupParticipant } from "./messagingAuthorizationService.js";

const GROUP_TYPES = new Set(["staff_group", "class_group"]);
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

async function assertStaffGroupParticipant({ tenantId, userId, role, session }) {
  if (!["accountant", "librarian", "transport_manager"].includes(role)) return true;
  return Boolean(await query(Staff.findOne({
    tenantId, userId, employmentStatus: { $in: ["active", "on_leave"] },
  }), session).select("_id").lean());
}

async function assertEligibleInvitee({ tenantId, actorUserId, actorRole, targetUserId, targetRole, conversation, session }) {
  const target = await query(User.findOne({
    _id: targetUserId, tenantId, role: targetRole, status: "active",
  }), session).select("_id role").lean();
  if (!await assertClassGroupParticipant({ tenantId, userId: actorUserId, role: actorRole, conversation, session })) throw fail("MESSAGING_RELATIONSHIP_NOT_ALLOWED", "Actor is not eligible for this class group");
  if (!await assertClassGroupParticipant({ tenantId, userId: targetUserId, role: targetRole, conversation, session })) throw fail("MESSAGING_RELATIONSHIP_NOT_ALLOWED", "Target is not eligible for this class group");
  if (!target || !isRoleAllowedForConversation({
    conversationType: conversation.type, role: targetRole, policy: await getConversationPolicy(tenantId, session) || {},
  })) throw fail("MESSAGING_RECIPIENT_INACTIVE", "The selected participant is not eligible for this group");
  if (conversation.type === "staff_group") {
    const [actorEligible, targetEligible] = await Promise.all([
      assertStaffGroupParticipant({ tenantId, userId: actorUserId, role: actorRole, session }),
      assertStaffGroupParticipant({ tenantId, userId: targetUserId, role: targetRole, session }),
    ]);
    if (!actorEligible || !targetEligible) {
      throw fail("MESSAGING_RELATIONSHIP_NOT_ALLOWED", "Both participants must have a current school staff relationship");
    }
  }
  return target;
}

async function fenceOpenGroupMutation({ tenantId, conversationId, session }) {
  const update = await query(Conversation.updateOne(
    { _id: conversationId, tenantId, status: "open" },
    { $inc: { membershipRevision: 1 } },
  ), session);
  if (update.matchedCount !== 1) {
    throw fail("MESSAGING_CONVERSATION_MUST_BE_CLOSED", "The group is no longer open for membership changes");
  }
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
  contextType = "class", deliveryMode = "discussion",
}) {
  assertActor({ tenantId, userId, role });
  if (!GROUP_TYPES.has(type) || !Array.isArray(memberIds)
    || (type === "staff_group" && memberIds.length > 49)
    || typeof title !== "string" || !title.trim() || title.trim().length > 160
    || typeof description !== "string" || description.length > 1000) {
    throw fail("MESSAGING_INVALID_INPUT", "Provide a supported group type, title, description and valid members");
  }
  if (type === "class_group" && (!validId(contextId) || !["class", "section"].includes(contextType)
    || !["announcement", "discussion"].includes(deliveryMode) || memberIds.length)) {
    throw fail("MESSAGING_INVALID_INPUT", "Class messages require a class or section audience and a supported delivery mode; recipients are resolved by the server");
  }
  if (type !== "class_group" && (contextId != null || contextType !== "class" || deliveryMode !== "discussion")) {
    throw fail("MESSAGING_INVALID_INPUT", "Only class messages accept audience context or delivery mode");
  }
  const normalizedIds = [...new Set(memberIds.map(String))];
  if (normalizedIds.some((id) => !validId(id) || sameId(id, userId))) throw fail("MESSAGING_INVALID_INPUT", "Initial members must be valid users other than the creator");
  const session = await mongoose.startSession();
  let result;
  try {
    await session.withTransaction(async () => {
      const policy = await getConversationPolicy(tenantId, session);
      if (!policy || policy.messagingEnabled === false || !isRoleAllowedForConversation({ conversationType: type, role, policy })) {
        throw fail("MESSAGING_POLICY_BLOCKED", "School policy does not allow this group type");
      }
      const actor = await query(User.findOne({ _id: userId, tenantId, role, status: "active" }), session).select("_id").lean();
      if (!actor) throw fail("MESSAGING_PARTICIPANT_INACTIVE", "The group creator is no longer active");
      const conversationContext = { type, contextType: type === "class_group" ? contextType : "none", contextId: type === "class_group" ? contextId : null };
      if (!await assertClassGroupParticipant({ tenantId, userId, role, conversation: conversationContext, session })
        || (type === "staff_group" && !await assertStaffGroupParticipant({ tenantId, userId, role, session }))) {
        throw fail("MESSAGING_RELATIONSHIP_NOT_ALLOWED", "Creator is not eligible for this group or audience");
      }
      let participants = [];
      if (type === "class_group") {
        const Section = contextType === "section" ? (await import("../models/Section.js")).default : null;
        const section = Section
          ? await query(Section.findOne({ _id: contextId, tenantId, status: "active" }), session).select("_id classId").lean() : null;
        const schoolClass = contextType === "class"
          ? await query(SchoolClass.findOne({ _id: contextId, tenantId, status: "active" }), session).select("_id academicYearId").lean()
          : section ? await query(SchoolClass.findOne({ _id: section.classId, tenantId, status: "active" }), session).select("_id academicYearId").lean() : null;
        if (!schoolClass || (contextType === "section" && (!section || !sameId(section.classId, schoolClass._id)))) throw fail("MESSAGING_RELATIONSHIP_NOT_ALLOWED", "The selected class or section is not active");
        const enrollments = await query(Enrollment.find({
          tenantId, classId: schoolClass._id, academicYearId: schoolClass.academicYearId, status: "active",
          ...(contextType === "section" ? { sectionId: section._id } : {}),
        }), session).select("studentId").lean();
        const studentIds = [...new Set(enrollments.map((item) => String(item.studentId)))];
        const students = studentIds.length ? await query(Student.find({ tenantId, _id: { $in: studentIds }, status: "active" }), session).select("_id userId").lean() : [];
        const accountIds = [...new Set(students.map((item) => String(item.userId || "")).filter(Boolean))];
        const accounts = accountIds.length ? await query(User.find({ _id: { $in: accountIds }, tenantId, role: "student", status: "active" }), session).select("_id role").lean() : [];
        const eligibleAccountIds = new Set(accounts.map((item) => String(item._id)));
        participants = students.filter((item) => eligibleAccountIds.has(String(item.userId))).map((item) => ({ _id: item.userId, role: "student" }));
        if (!participants.length) throw fail("MESSAGING_NO_RECIPIENTS", "No active student accounts are enrolled in this audience");
      } else {
        for (const targetId of normalizedIds) {
          const target = await query(User.findOne({ _id: targetId, tenantId, status: "active" }), session).select("_id role").lean();
          if (!target) throw fail("MESSAGING_RECIPIENT_INACTIVE", "An initial member is no longer active");
          await assertEligibleInvitee({ tenantId, actorUserId: userId, actorRole: role, targetUserId: targetId, targetRole: target.role, conversation: conversationContext, session });
          participants.push(target);
        }
      }
      const isClassAnnouncement = type === "class_group" && deliveryMode === "announcement";
      const [conversation] = await Conversation.create([{
        tenantId, type, title: title.trim(), description: description.trim(),
        contextType: conversationContext.contextType, contextId: conversationContext.contextId,
        createdBy: userId, memberCount: type === "class_group" ? participants.length + 1 : 1,
        settings: { onlyAdminsCanPost: isClassAnnouncement, allowReplies: !isClassAnnouncement },
      }], { session });
      await ConversationMember.create([{
        tenantId, conversationId: conversation._id, userId, roleAtJoin: role,
        memberType: "owner", status: "active", joinedAt: new Date(),
      }], { session });
      await ConversationMember.insertMany(participants.map((target) => ({
        tenantId, conversationId: conversation._id, userId: target._id, roleAtJoin: target.role,
        memberType: "member", status: type === "class_group" ? "active" : "invited",
        ...(type === "class_group" ? { joinedAt: new Date() } : { invitedBy: userId }),
      })), { session, ordered: true });
      await appendAudit({ tenantId, conversationId: conversation._id, actorUserId: userId, actorRole: role, action: "group.created", newValue: type === "class_group" ? `${contextType}:${deliveryMode}:${participants.length}` : type, session });
      result = { conversation: conversation.toObject(), invitedCount: type === "class_group" ? 0 : participants.length, memberCount: type === "class_group" ? participants.length + 1 : 1, audienceCount: type === "class_group" ? participants.length : undefined };
    });
  } finally { await session.endSession(); }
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
        await fenceOpenGroupMutation({ tenantId, conversationId, session });
        const membershipUpdate = await query(ConversationMember.updateOne({
          _id: existing._id, tenantId, status: existing.status,
        }, {
          $set: { status: "invited", invitedBy: userId, memberType: "member", leftAt: null, removedAt: null, removedBy: null, joinedAt: null },
        }), session);
        if (membershipUpdate.modifiedCount !== 1) throw fail("MESSAGING_MEMBERSHIP_CONFLICT", "Membership changed concurrently");
        await appendAudit({ tenantId, conversationId, actorUserId: userId, actorRole: role, targetUserId, action: "member.invited", previousValue: existing.status, newValue: "invited", session });
        result = { membership: { ...existing, status: "invited", invitedBy: userId }, created: true };
      } else {
        const [membership] = await ConversationMember.create([{
          tenantId, conversationId, userId: targetUserId, roleAtJoin: targetRole,
          memberType: "member", status: "invited", invitedBy: userId,
        }], { session });
        await fenceOpenGroupMutation({ tenantId, conversationId, session });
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
      if (!accept) await fenceOpenGroupMutation({ tenantId, conversationId, session });
      const changed = await query(ConversationMember.updateOne({
        _id: membership._id, tenantId, status: "invited",
      }, {
        $set: accept ? { status: "active", joinedAt: new Date() } : { status: "left", leftAt: new Date() },
      }), session);
      if (changed.modifiedCount !== 1) throw fail("MESSAGING_MEMBERSHIP_CONFLICT", "Invitation changed concurrently");
      if (accept) {
        const countUpdate = await query(Conversation.updateOne(
          { _id: conversationId, tenantId, status: "open" },
          { $inc: { memberCount: 1, membershipRevision: 1 } },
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
  if (!validId(conversationId) || !["leave", "remove", "block", "promote", "demote", "transfer_ownership"].includes(action)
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
      if (action === "transfer_ownership") {
        if (actorMembership.memberType !== "owner" || sameId(target.userId, userId) || target.status !== "active") {
          throw fail("MESSAGING_FORBIDDEN", "Only the owner can transfer ownership to another active member");
        }
        if (target.memberType === "owner") throw fail("MESSAGING_MEMBERSHIP_CONFLICT", "The target is already the owner");
        await fenceOpenGroupMutation({ tenantId, conversationId, session });
        const previousOwner = await query(ConversationMember.updateOne(
          { _id: actorMembership._id, tenantId, status: "active", memberType: "owner" },
          { $set: { memberType: "moderator" } },
        ), session);
        const nextOwner = await query(ConversationMember.updateOne(
          { _id: target._id, tenantId, status: "active", memberType: target.memberType },
          { $set: { memberType: "owner" } },
        ), session);
        if (previousOwner.modifiedCount !== 1 || nextOwner.modifiedCount !== 1) {
          throw fail("MESSAGING_MEMBERSHIP_CONFLICT", "Ownership changed concurrently");
        }
        await appendAudit({ tenantId, conversationId, actorUserId: userId, actorRole: role, targetUserId, action: "member.ownership_transferred", previousValue: "owner", newValue: "owner", session });
        result = { changed: true, memberType: "owner" };
        return;
      }
      if (action === "promote" || action === "demote") {
        if (actorMembership.memberType !== "owner" || sameId(target.userId, userId)) throw fail("MESSAGING_FORBIDDEN", "Only the owner can change another member's moderator role");
        if (target.status !== "active") throw fail("MESSAGING_MEMBERSHIP_CONFLICT", "Only active members can be moderators");
        const memberType = action === "promote" ? "moderator" : "member";
        if (target.memberType === memberType) { result = { changed: false, memberType }; return; }
        await fenceOpenGroupMutation({ tenantId, conversationId, session });
        const roleUpdate = await query(ConversationMember.updateOne({ _id: target._id, tenantId, status: "active" }, { $set: { memberType } }), session);
        if (roleUpdate.modifiedCount !== 1) throw fail("MESSAGING_MEMBERSHIP_CONFLICT", "Membership changed concurrently");
        await appendAudit({ tenantId, conversationId, actorUserId: userId, actorRole: role, targetUserId, action: action === "promote" ? "member.promoted" : "member.demoted", previousValue: target.memberType, newValue: memberType, session });
        result = { changed: true, memberType };
        return;
      }
      if (target.memberType === "owner" && action !== "leave") throw fail("MESSAGING_OWNER_TRANSFER_REQUIRED", "Transfer ownership before removing or blocking the owner");
      if (["remove", "block"].includes(action) && actorMembership.memberType === "moderator"
        && target.memberType !== "member") {
        throw fail("MESSAGING_FORBIDDEN", "Moderators cannot remove or block the owner or another moderator");
      }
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
      }, { $inc: { memberCount: -1, membershipRevision: 1 } }), session);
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
        const closeUpdate = await query(Conversation.updateOne({ _id: conversationId, tenantId, status: "open" }, {
          $set: { status: "closed", closedAt: new Date(), closedBy: userId },
        }), session);
        if (closeUpdate.modifiedCount !== 1) throw fail("MESSAGING_MEMBERSHIP_CONFLICT", "Group close state changed concurrently");
        await appendEvent({ tenantId, conversationId, eventType: "conversation.closed", eventId: `conversation:${conversationId}:closed:${randomUUID()}`, payload: { actorUserId: String(userId) }, session });
        await appendAudit({ tenantId, conversationId, actorUserId: userId, actorRole: role, action: "conversation.closed", previousValue: "open", newValue: "closed", session });
        result = { changed: true, status: "closed" };
      } else if (action === "archive") {
        if (conversation.status !== "closed") throw fail("MESSAGING_CONVERSATION_MUST_BE_CLOSED", "Close the group before archiving it");
        if (conversation.archivedAt) {
          result = { changed: false, status: "archived" };
          return;
        }
        const archivedAt = new Date();
        const update = await query(Conversation.updateOne({
          _id: conversationId, tenantId, status: "closed", archivedAt: null,
        }, { $set: { archivedAt, archivedBy: userId } }), session);
        if (update.modifiedCount !== 1) throw fail("MESSAGING_MEMBERSHIP_CONFLICT", "Group archive state changed concurrently");
        await appendAudit({ tenantId, conversationId, actorUserId: userId, actorRole: role, action: "conversation.archived", previousValue: "closed", newValue: "archived", session });
        result = { changed: true, status: "archived" };
      } else {
        if (conversation.status !== "closed" || conversation.archivedAt) throw fail("MESSAGING_MEMBERSHIP_CONFLICT", "Only a closed, unarchived group can be reopened");
        const reopenUpdate = await query(Conversation.updateOne({ _id: conversationId, tenantId, status: "closed", archivedAt: null }, {
          $set: { status: "open" }, $unset: { closedAt: 1, closedBy: 1 },
        }), session);
        if (reopenUpdate.modifiedCount !== 1) throw fail("MESSAGING_MEMBERSHIP_CONFLICT", "Group reopen state changed concurrently");
        await appendAudit({ tenantId, conversationId, actorUserId: userId, actorRole: role, action: "conversation.reopened", previousValue: "closed", newValue: "open", session });
        result = { changed: true, status: "open" };
      }
    });
  } finally { await session.endSession(); }
  return result;
}
