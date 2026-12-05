import mongoose from "mongoose";

import Conversation from "../models/Conversation.js";
import ConversationMember from "../models/ConversationMember.js";
import User from "../models/User.js";
import Student from "../models/Student.js";
import Guardian from "../models/Guardian.js";
import StudentGuardian from "../models/StudentGuardian.js";
import Enrollment from "../models/Enrollment.js";
import TeacherAssignment from "../models/TeacherAssignment.js";
import Staff from "../models/Staff.js";
import ConversationPolicy from "../models/ConversationPolicy.js";
import {
  getConversationPolicy,
  isRoleAllowedForConversation,
} from "./messagingAuthorizationService.js";
import { resolveMessagingRecipients } from "./messagingRecipientService.js";

const STAFF_ROLES = ["school_admin", "principal", "teacher", "accountant", "librarian", "transport_manager"];
const NON_TEACHING_STAFF_ROLES = ["accountant", "librarian", "transport_manager"];
const sameId = (a, b) => String(a || "") === String(b || "");
const validId = (value) => mongoose.isValidObjectId(value);

function failure(code, message) {
  return Object.assign(new Error(message), { code });
}

function deriveConversationType(senderRole, recipientRole) {
  const pair = new Set([senderRole, recipientRole]);
  if (pair.has("parent") && pair.has("teacher") && pair.size === 2) return "parent_teacher";
  if (pair.has("student") && pair.has("teacher") && pair.size === 2) return "student_teacher";
  if (STAFF_ROLES.includes(senderRole) && STAFF_ROLES.includes(recipientRole)) return "staff_direct";
  throw failure("MESSAGING_RECIPIENT_NOT_ALLOWED", "These participants cannot start a direct conversation");
}

function makeDirectKey(type, firstUserId, secondUserId, contextId = null) {
  const users = [String(firstUserId), String(secondUserId)].sort();
  return type === "student_teacher"
    ? `${type}:${String(contextId)}:${users.join(":")}`
    : `${type}:${users.join(":")}`;
}

function chooseStudentContext(sender, recipient, requestedStudentId) {
  const available = new Set([
    ...(sender.studentIds || []).map(String),
    ...(recipient.studentIds || []).map(String),
  ]);
  if (requestedStudentId) {
    if (!validId(requestedStudentId) || !available.has(String(requestedStudentId))) {
      throw failure("MESSAGING_STUDENT_CONTEXT_FORBIDDEN", "The selected student is not linked to this conversation");
    }
    return requestedStudentId;
  }
  const common = (sender.studentIds || []).map(String)
    .filter((id) => (recipient.studentIds || []).map(String).includes(id));
  if (common.length === 1) return common[0];
  if (common.length > 1) throw failure("MESSAGING_STUDENT_CONTEXT_REQUIRED", "Select which student this conversation concerns");
  throw failure("MESSAGING_STUDENT_CONTEXT_FORBIDDEN", "No shared active student relationship was found");
}

async function validateAndBuildContext({ session, tenantId, senderUserId, senderRole, recipientUserId, recipientRole, type, studentId }) {
  const [sender, recipient] = await Promise.all([
    User.findOne({ _id: senderUserId, tenantId, role: senderRole, status: "active" }).session(session).select("_id").lean(),
    User.findOne({ _id: recipientUserId, tenantId, role: recipientRole, status: "active" }).session(session).select("_id").lean(),
  ]);
  if (!sender || !recipient) throw failure("MESSAGING_PARTICIPANT_INACTIVE", "A conversation participant is no longer active");

  if (type === "staff_direct") {
    for (const [userId, role] of [[senderUserId, senderRole], [recipientUserId, recipientRole]]) {
      if (NON_TEACHING_STAFF_ROLES.includes(role)) {
        const staff = await Staff.exists({
          tenantId, userId, employmentStatus: { $in: ["active", "on_leave"] },
        }).session(session);
        if (!staff) throw failure("MESSAGING_STAFF_INACTIVE", "A staff participant is not currently eligible");
      }
    }
    return { contextType: "none", contextId: null, academicYearId: null };
  }

  const student = await Student.findOne({ _id: studentId, tenantId, status: "active" })
    .session(session).select("_id userId").lean();
  const enrollment = student ? await Enrollment.findOne({
    tenantId, studentId, status: "active",
  }).session(session).select("_id studentId classId sectionId academicYearId").lean() : null;
  if (!student || !enrollment) throw failure("MESSAGING_STUDENT_INACTIVE", "The student or active enrollment is unavailable");

  const teacherUserId = senderRole === "teacher" ? senderUserId : recipientUserId;
  const teacher = await User.findOne({
    _id: teacherUserId, tenantId, role: "teacher", status: "active",
  }).session(session).select("_id").lean();
  const assignment = teacher ? await TeacherAssignment.findOne({
    tenantId, teacherId: teacherUserId,
    academicYearId: enrollment.academicYearId,
    classId: enrollment.classId,
    status: "active",
    ...(enrollment.sectionId
      ? { $or: [{ sectionId: null }, { sectionId: enrollment.sectionId }] }
      : { sectionId: null }),
  }).session(session).select("_id").lean() : null;
  if (!teacher || !assignment) throw failure("MESSAGING_TEACHER_ASSIGNMENT_INACTIVE", "The teacher is no longer assigned to this student");

  if (type === "parent_teacher") {
    const parentUserId = senderRole === "parent" ? senderUserId : recipientUserId;
    const guardian = await Guardian.findOne({
      tenantId, userId: parentUserId, status: "active",
    }).session(session).select("_id").lean();
    const link = guardian ? await StudentGuardian.findOne({
      tenantId, studentId, guardianId: guardian._id, status: "active",
      receivesCommunication: true,
      $or: [
        { canAccessPortal: true },
        { isPrimary: true, canAccessPortal: { $exists: false } },
      ],
    }).session(session).select("_id").lean() : null;
    if (!guardian || !link) throw failure("MESSAGING_GUARDIAN_LINK_INACTIVE", "The parent no longer has communication access to this student");
    return {
      contextType: "student", contextId: student._id, academicYearId: enrollment.academicYearId,
      studentId: student._id, enrollmentId: enrollment._id, guardianId: guardian._id,
      parentUserId, teacherUserId, teacherAssignmentId: assignment._id,
    };
  }

  const studentUserId = senderRole === "student" ? senderUserId : recipientUserId;
  if (!sameId(student.userId, studentUserId)) {
    throw failure("MESSAGING_STUDENT_ACCOUNT_MISMATCH", "The student account is not linked to this student record");
  }
  return {
    contextType: "student", contextId: student._id, academicYearId: enrollment.academicYearId,
  };
}

/**
 * Creates a one-to-one conversation and both active memberships atomically.
 * Recipient discovery is reciprocal, then all critical identities and
 * relationships are revalidated inside the MongoDB transaction.
 */
export async function createDirectConversation({
  tenantId,
  senderUserId,
  senderRole,
  recipientUserId,
  recipientRole,
  studentId = null,
}) {
  if (![tenantId, senderUserId, recipientUserId].every(validId)
    || !senderRole || !recipientRole || sameId(senderUserId, recipientUserId)
    || senderRole === "platform_admin" || recipientRole === "platform_admin") {
    throw failure("MESSAGING_INVALID_PARTICIPANTS", "Valid, distinct school participants are required");
  }

  const type = deriveConversationType(senderRole, recipientRole);
  const policy = await getConversationPolicy(tenantId);
  if (!policy || policy.messagingEnabled === false
    || !isRoleAllowedForConversation({ conversationType: type, role: senderRole, policy })
    || !isRoleAllowedForConversation({ conversationType: type, role: recipientRole, policy })) {
    throw failure("MESSAGING_POLICY_BLOCKED", "School messaging policy does not allow this conversation");
  }

  const [senderRecipients, recipientRecipients] = await Promise.all([
    resolveMessagingRecipients({ tenantId, userId: senderUserId, role: senderRole }),
    resolveMessagingRecipients({ tenantId, userId: recipientUserId, role: recipientRole }),
  ]);
  const senderView = senderRecipients.find((item) => sameId(item.userId, recipientUserId) && item.role === recipientRole);
  const recipientView = recipientRecipients.find((item) => sameId(item.userId, senderUserId) && item.role === senderRole);
  const teacherToStudent = senderRole === "teacher" && recipientRole === "student";
  if (!senderView || (!recipientView && !teacherToStudent)) {
    throw failure("MESSAGING_RELATIONSHIP_NOT_ALLOWED", "The participants do not have a current school relationship");
  }

  let resolvedStudentId = null;
  if (type === "parent_teacher" || type === "student_teacher") {
    if (teacherToStudent) {
      if (!validId(studentId) || !(senderView.studentIds || []).some((candidate) => sameId(candidate, studentId))) {
        throw failure("MESSAGING_STUDENT_CONTEXT_FORBIDDEN", "The selected student is not currently assigned to this teacher");
      }
      resolvedStudentId = studentId;
    } else {
      resolvedStudentId = chooseStudentContext(senderView, recipientView, studentId);
    }
  }
  if (type === "parent_teacher" && !resolvedStudentId) {
    throw failure("MESSAGING_STUDENT_CONTEXT_REQUIRED", "Select a student for this parent-teacher conversation");
  }

  const directKey = type === "parent_teacher"
    ? null
    : makeDirectKey(type, senderUserId, recipientUserId, resolvedStudentId);
  const parentUserId = senderRole === "parent" ? senderUserId : recipientUserId;
  const legacyGuardian = type === "parent_teacher"
    ? await Guardian.findOne({ tenantId, userId: parentUserId, status: "active" }).select("_id").lean()
    : null;
  const existingFilter = type === "parent_teacher"
    ? {
      tenantId, type, studentId: resolvedStudentId,
      ...(legacyGuardian ? { guardianId: legacyGuardian._id } : {}),
      parentUserId,
      teacherUserId: senderRole === "teacher" ? senderUserId : recipientUserId,
    }
    : { tenantId, type, directKey };

  const session = await mongoose.startSession();
  let conversation;
  let created = false;
  try {
    await session.withTransaction(async () => {
      const policyDoc = await ConversationPolicy.findOne({ tenantId }).session(session).lean();
      const currentPolicy = policyDoc || await getConversationPolicy(tenantId);
      if (!currentPolicy || currentPolicy.messagingEnabled === false
        || !isRoleAllowedForConversation({ conversationType: type, role: senderRole, policy: currentPolicy })
        || !isRoleAllowedForConversation({ conversationType: type, role: recipientRole, policy: currentPolicy })) {
        throw failure("MESSAGING_POLICY_BLOCKED", "School messaging policy no longer allows this conversation");
      }
      const context = await validateAndBuildContext({
        session, tenantId, senderUserId, senderRole, recipientUserId, recipientRole,
        type, studentId: resolvedStudentId,
      });
      const existing = await Conversation.findOne(existingFilter).session(session).lean();
      if (existing) {
        for (const participant of [
          { userId: senderUserId, role: senderRole, memberType: "owner" },
          { userId: recipientUserId, role: recipientRole, memberType: "member" },
        ]) {
          const membership = await ConversationMember.findOne({
            tenantId, conversationId: existing._id, userId: participant.userId,
          }).session(session).lean();
          if (membership && (membership.status !== "active" || membership.roleAtJoin !== participant.role)) {
            throw failure("MESSAGING_MEMBERSHIP_INACTIVE", "An existing conversation membership is not active");
          }
          if (!membership) {
            await ConversationMember.create([{
              tenantId, conversationId: existing._id,
              userId: participant.userId, roleAtJoin: participant.role,
              memberType: participant.memberType, status: "active",
            }], { session });
          }
        }
        conversation = existing;
        return;
      }

      const [createdConversation] = await Conversation.create([{
        tenantId, type, ...context, ...(directKey ? { directKey } : {}),
        title: "", description: "", memberCount: 2,
        createdBy: senderUserId,
      }], { session });
      await ConversationMember.create([
        {
          tenantId, conversationId: createdConversation._id,
          userId: senderUserId, roleAtJoin: senderRole, memberType: "owner", status: "active",
        },
        {
          tenantId, conversationId: createdConversation._id,
          userId: recipientUserId, roleAtJoin: recipientRole, memberType: "member", status: "active",
          invitedBy: senderUserId,
        },
      ], { session, ordered: true });
      conversation = createdConversation.toObject();
      created = true;
    });
  } catch (error) {
    if (error?.code === 11000) {
      // A concurrent request may have won the unique-key race. Recover in a
      // fresh transaction and repeat all policy, relationship and membership
      // checks; never return a conversation based on its existence alone.
      const recoverySession = await mongoose.startSession();
      try {
        let recoveredConversation = null;
        await recoverySession.withTransaction(async () => {
          const policyDoc = await ConversationPolicy.findOne({ tenantId })
            .session(recoverySession).lean();
          const currentPolicy = policyDoc || await getConversationPolicy(tenantId);
          if (!currentPolicy || currentPolicy.messagingEnabled === false
            || !isRoleAllowedForConversation({ conversationType: type, role: senderRole, policy: currentPolicy })
            || !isRoleAllowedForConversation({ conversationType: type, role: recipientRole, policy: currentPolicy })) {
            throw failure("MESSAGING_POLICY_BLOCKED", "School messaging policy no longer allows this conversation");
          }
          await validateAndBuildContext({
            session: recoverySession, tenantId, senderUserId, senderRole,
            recipientUserId, recipientRole, type, studentId: resolvedStudentId,
          });
          const existing = await Conversation.findOne(existingFilter)
            .session(recoverySession).lean();
          if (!existing) throw error;
          for (const participant of [
            { userId: senderUserId, role: senderRole, memberType: "owner" },
            { userId: recipientUserId, role: recipientRole, memberType: "member" },
          ]) {
            const membership = await ConversationMember.findOne({
              tenantId, conversationId: existing._id, userId: participant.userId,
            }).session(recoverySession).lean();
            if (membership && (membership.status !== "active" || membership.roleAtJoin !== participant.role)) {
              throw failure("MESSAGING_MEMBERSHIP_INACTIVE", "An existing conversation membership is not active");
            }
            if (!membership) {
              await ConversationMember.create([{
                tenantId, conversationId: existing._id,
                userId: participant.userId, roleAtJoin: participant.role,
                memberType: participant.memberType, status: "active",
                ...(participant.userId === recipientUserId ? { invitedBy: senderUserId } : {}),
              }], { session: recoverySession });
            }
          }
          recoveredConversation = existing;
        });
        if (recoveredConversation) return { conversation: recoveredConversation, created: false };
      } finally {
        await recoverySession.endSession();
      }
    }
    throw error;
  } finally {
    await session.endSession();
  }
  return { conversation, created };
}

export { deriveConversationType, makeDirectKey };
