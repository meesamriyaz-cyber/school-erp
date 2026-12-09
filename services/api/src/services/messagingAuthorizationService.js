import mongoose from "mongoose";

import User from "../models/User.js";
import Student from "../models/Student.js";
import Guardian from "../models/Guardian.js";
import StudentGuardian from "../models/StudentGuardian.js";
import Enrollment from "../models/Enrollment.js";
import TeacherAssignment from "../models/TeacherAssignment.js";
import Staff from "../models/Staff.js";
import SchoolClass from "../models/SchoolClass.js";

import ConversationMember from "../models/ConversationMember.js";
import ConversationPolicy from "../models/ConversationPolicy.js";

export const SCHOOL_STAFF_ROLES = [
  "school_admin", "principal", "teacher", "accountant", "librarian", "transport_manager",
];
export const STUDENT_ROLES = ["student"];
export const PARENT_ROLES = ["parent"];

export const isRoleAllowedForConversation = ({ conversationType, role, policy = {} }) => {
  if (!conversationType || !role || role === "platform_admin") return false;
  switch (conversationType) {
    case "parent_teacher":
      return ["parent", "teacher"].includes(role);
    case "student_teacher":
      return policy.messagingEnabled !== false
        && policy.teacherStudentMessagingEnabled !== false
        && ["student", "teacher"].includes(role);
    case "parent_group":
      return role === "parent" && policy.parentGroupMessagingEnabled === true;
    case "class_group":
      return policy.messagingEnabled !== false
        && policy.classGroupMessagingEnabled === true
        && ["teacher", "student"].includes(role)
        && (role !== "student" || policy.studentMessagingEnabled === true);
    case "staff_group":
      return SCHOOL_STAFF_ROLES.includes(role) && policy.staffGroupMessagingEnabled !== false;
    case "staff_direct":
    case "direct":
      return SCHOOL_STAFF_ROLES.includes(role);
    case "group":
      return SCHOOL_STAFF_ROLES.includes(role)
        || (role === "parent" && policy.parentGroupMessagingEnabled === true)
        || (role === "student" && policy.studentMessagingEnabled === true);
    default:
      return false;
  }
};

const sameId = (left, right) => Boolean(left && right && String(left) === String(right));
const validObjectId = (value) => mongoose.isValidObjectId(value);
const inSession = (query, session) => session ? query.session(session) : query;

async function activeStudentContext({ tenantId, studentId, session = null }) {
  if (!validObjectId(studentId)) return null;
  const [student, enrollment] = await Promise.all([
    inSession(Student.findOne({ _id: studentId, tenantId, status: "active" }), session).select("_id userId").lean(),
    inSession(Enrollment.findOne({ tenantId, studentId, status: "active" }), session)
      .select("_id studentId classId sectionId academicYearId").lean(),
  ]);
  return student && enrollment ? { student, enrollment } : null;
}

async function teacherHasCurrentAssignment({ tenantId, userId, enrollment, session = null }) {
  if (!enrollment) return false;
  const teacher = await inSession(User.findOne({
    _id: userId, tenantId, role: "teacher", status: "active",
  }), session).select("_id").lean();
  if (!teacher) return false;
  return Boolean(await inSession(TeacherAssignment.findOne({
    tenantId, teacherId: userId,
    academicYearId: enrollment.academicYearId,
    classId: enrollment.classId,
    status: "active",
    ...(enrollment.sectionId
      ? { $or: [{ sectionId: null }, { sectionId: enrollment.sectionId }] }
      : { sectionId: null }),
  }), session));
}

async function parentHasCurrentRelationship({ tenantId, userId, studentId, expectedGuardianId = null, session = null }) {
  const [user, guardian] = await Promise.all([
    inSession(User.findOne({ _id: userId, tenantId, role: "parent", status: "active" }), session).select("_id").lean(),
    inSession(Guardian.findOne({ tenantId, userId, status: "active" }), session).select("_id").lean(),
  ]);
  if (!user || !guardian || (expectedGuardianId && !sameId(guardian._id, expectedGuardianId))) return false;
  return Boolean(await inSession(StudentGuardian.findOne({
    tenantId, studentId, guardianId: guardian._id, status: "active",
    receivesCommunication: true,
    $or: [
      { canAccessPortal: true },
      { isPrimary: true, canAccessPortal: { $exists: false } },
    ],
  }), session));
}

export async function assertClassGroupParticipant({ tenantId, userId, role, conversation, session = null }) {
  if (conversation.type !== "class_group") return true;
  if (!validObjectId(conversation.contextId) || !["teacher", "student"].includes(role)) return false;
  const contextType = conversation.contextType === "section" ? "section" : "class";
  const Section = contextType === "section" ? (await import("../models/Section.js")).default : null;
  const [schoolClass, section] = await Promise.all([
    contextType === "class" ? inSession(SchoolClass.findOne({ _id: conversation.contextId, tenantId, status: "active" }), session).select("_id academicYearId").lean() : Promise.resolve(null),
    Section ? inSession(Section.findOne({ _id: conversation.contextId, tenantId, status: "active" }), session).select("_id classId").lean() : Promise.resolve(null),
  ]);
  const targetClassId = schoolClass?._id || section?.classId;
  if (!targetClassId) return false;
  const classRecord = schoolClass || await inSession(SchoolClass.findOne({ _id: targetClassId, tenantId, status: "active" }), session).select("_id academicYearId").lean();
  if (!classRecord) return false;
  if (role === "student") {
    const student = await inSession(Student.findOne({ tenantId, userId, status: "active" }), session).select("_id").lean();
    if (!student) return false;
    return Boolean(await inSession(Enrollment.findOne({ tenantId, studentId: student._id, classId: classRecord._id, academicYearId: classRecord.academicYearId, status: "active", ...(contextType === "section" ? { sectionId: section._id } : {}) }), session).select("_id").lean());
  }
  return Boolean(await inSession(TeacherAssignment.findOne({ tenantId, teacherId: userId, classId: classRecord._id, academicYearId: classRecord.academicYearId, status: "active", ...(contextType === "section" ? { $or: [{ sectionId: null }, { sectionId: section._id }] } : { sectionId: null }) }), session).select("_id").lean());
}

async function participantIsCurrentlyEligible({ tenantId, userId, role, conversation, policy, session = null }) {
  const user = await inSession(User.findOne({ _id: userId, tenantId, role, status: "active" }), session).select("_id").lean();
  if (!user) return false;

  const studentId = conversation.contextType === "student" && conversation.contextId
    ? conversation.contextId
    : conversation.studentId;

  if (role === "parent") {
    if (!studentId) return conversation.type === "parent_group"
      && policy.parentGroupMessagingEnabled === true;
    return parentHasCurrentRelationship({
      tenantId, userId, studentId,
      expectedGuardianId: sameId(conversation.parentUserId, userId) ? conversation.guardianId : null,
      session,
    });
  }

  if (role === "student") {
    // Class-group conversations identify their audience through contextType /
    // contextId, not the legacy one-student conversation.studentId field.
    // Reuse the same current-enrollment check used when the group is created.
    if (conversation.type === "class_group") {
      return assertClassGroupParticipant({ tenantId, userId, role, conversation, session });
    }
    const context = await activeStudentContext({ tenantId, studentId, session });
    return Boolean(context && sameId(context.student.userId, userId));
  }

  if (role === "teacher") {
    if (conversation.type === "class_group"
      && !await assertClassGroupParticipant({ tenantId, userId, role, conversation, session })) return false;
    if (!studentId) return true;
    const context = await activeStudentContext({ tenantId, studentId, session });
    return Boolean(context && await teacherHasCurrentAssignment({
      tenantId, userId, enrollment: context.enrollment, session,
    }));
  }

  if (role === "school_admin" || role === "principal") return true;

  if (["accountant", "librarian", "transport_manager"].includes(role)) {
    return Boolean(await inSession(Staff.findOne({
      tenantId, userId, employmentStatus: { $in: ["active", "on_leave"] },
    }), session));
  }

  return false;
};

/**
 * Membership is necessary, never sufficient. This service revalidates the
 * authenticated account, school policy and the participant's current school
 * relationship on every authorization decision.
 *
 * Legacy parent-teacher endpoints intentionally retain their existing
 * controller authorization until the membership backfill and API cutover.
 */
export async function authorizeConversationMember({
  tenantId,
  userId,
  role,
  conversation,
  allowClosed = true,
  session = null,
}) {
  if (!tenantId || !userId || !role || !conversation
    || !sameId(conversation.tenantId, tenantId)
    || role === "platform_admin"
    || (conversation.status !== "open" && !allowClosed)) return false;

  const [policyDoc, membership] = await Promise.all([
    inSession(ConversationPolicy.findOne({ tenantId }), session).lean(),
    inSession(ConversationMember.findOne({
      tenantId, conversationId: conversation._id, userId, roleAtJoin: role, status: "active",
    }), session).lean(),
  ]);
  if (!membership) return false;
  const policy = policyDoc || {};
  if (policy.messagingEnabled === false
    || !isRoleAllowedForConversation({ conversationType: conversation.type, role, policy })) return false;

  return participantIsCurrentlyEligible({ tenantId, userId, role, conversation, policy, session });
}

export async function getConversationPolicy(tenantId, session = null) {
  if (!tenantId) return null;
  const policy = await inSession(ConversationPolicy.findOne({ tenantId }), session).lean();
  return policy || {
    tenantId,
    messagingEnabled: true,
    studentMessagingEnabled: true,
    teacherStudentMessagingEnabled: true,
    studentAllowedRecipientRoles: ["teacher"],
    studentPeerMessagingEnabled: false,
    parentPeerMessagingEnabled: false,
    parentGroupMessagingEnabled: false,
    classGroupMessagingEnabled: false,
    staffGroupMessagingEnabled: true,
    attachmentsEnabled: false,
    studentAttachmentsEnabled: false,
    moderationEnabled: true,
  };
}
