const id = (value) => value == null ? null : String(value);
const key = (...parts) => parts.map(id).join(":");
const mapById = (items) => new Map(items.map((item) => [id(item._id), item]));
const push = (items, value, limit) => { if (items.length < limit) items.push(value); };

function currentParentEligible(conversation, indexes) {
  const tenantId = id(conversation.tenantId);
  const student = indexes.students.get(id(conversation.studentId));
  const enrollment = indexes.enrollments.get(id(conversation.enrollmentId));
  const guardian = indexes.guardians.get(id(conversation.guardianId));
  const parent = indexes.users.get(id(conversation.parentUserId));
  const link = indexes.guardianLinks.get(key(conversation.studentId, conversation.guardianId));
  const reasons = [];
  if (!parent || id(parent.tenantId) !== tenantId || parent.role !== "parent" || parent.status !== "active") reasons.push("parent_user_missing_inactive_or_wrong_role");
  if (!guardian || id(guardian.tenantId) !== tenantId || guardian.status !== "active" || id(guardian.userId) !== id(conversation.parentUserId)) reasons.push("guardian_missing_inactive_or_not_linked");
  if (!link || id(link.tenantId) !== tenantId || link.status !== "active" || link.receivesCommunication !== true
    || !(link.canAccessPortal === true || (link.isPrimary === true && !Object.hasOwn(link, "canAccessPortal")))) reasons.push("guardian_relationship_not_currently_authorized");
  if (!student || id(student.tenantId) !== tenantId || student.status !== "active") reasons.push("student_missing_or_inactive");
  if (!enrollment || id(enrollment.tenantId) !== tenantId || id(enrollment.studentId) !== id(conversation.studentId) || enrollment.status !== "active") reasons.push("enrollment_missing_or_inactive_or_mismatched");
  return reasons;
}

function currentTeacherEligible(conversation, indexes) {
  const tenantId = id(conversation.tenantId);
  const teacher = indexes.users.get(id(conversation.teacherUserId));
  const enrollment = indexes.enrollments.get(id(conversation.enrollmentId));
  const assignment = indexes.assignments.get(id(conversation.teacherAssignmentId));
  const reasons = [];
  if (!teacher || id(teacher.tenantId) !== tenantId || teacher.role !== "teacher" || teacher.status !== "active") reasons.push("teacher_user_missing_inactive_or_wrong_role");
  if (!enrollment || id(enrollment.tenantId) !== tenantId || id(enrollment.studentId) !== id(conversation.studentId) || enrollment.status !== "active") reasons.push("active_enrollment_missing_or_mismatched");
  if (!assignment || id(assignment.tenantId) !== tenantId || id(assignment.teacherId) !== id(conversation.teacherUserId) || assignment.status !== "active") {
    reasons.push("teacher_assignment_missing_inactive_or_not_linked");
  } else if (enrollment && (id(assignment.classId) !== id(enrollment.classId)
    || id(assignment.academicYearId) !== id(enrollment.academicYearId)
    || (assignment.sectionId && id(assignment.sectionId) !== id(enrollment.sectionId)))) {
    reasons.push("teacher_assignment_context_mismatch");
  }
  return reasons;
}

/**
 * Pure, read-only planner. It never mutates records and deliberately never
 * reactivates, repairs, or changes an existing membership.
 */
export function buildLegacyMembershipBackfillPlan({
  conversations = [], users = [], students = [], guardians = [], guardianLinks = [],
  enrollments = [], assignments = [], memberships = [], sampleLimit = 100,
}) {
  const indexes = {
    users: mapById(users), students: mapById(students), guardians: mapById(guardians),
    enrollments: mapById(enrollments), assignments: mapById(assignments),
    guardianLinks: new Map(guardianLinks.map((item) => [key(item.studentId, item.guardianId), item])),
    memberships: new Map(memberships.map((item) => [key(item.tenantId, item.conversationId, item.userId), item])),
  };
  const counts = {
    legacyConversations: 0, eligibleConversations: 0, ineligibleConversations: 0,
    plannedMembershipInserts: 0, alreadyActiveEligible: 0,
    inactiveMembershipsPreserved: 0, activeMembershipsNeedingReview: 0,
    roleMismatchMemberships: 0, skippedIneligibleParticipants: 0,
  };
  const samples = {
    plannedInserts: [], alreadyActive: [], preservedInactive: [],
    activeMembershipsNeedingReview: [], roleMismatch: [], ineligible: [],
  };

  for (const conversation of conversations) {
    if (!["parent_teacher", undefined, null].includes(conversation.type)) continue;
    counts.legacyConversations += 1;
    const participants = [
      { userId: conversation.parentUserId, role: "parent", reasons: currentParentEligible(conversation, indexes) },
      { userId: conversation.teacherUserId, role: "teacher", reasons: currentTeacherEligible(conversation, indexes) },
    ];
    const conversationEligible = participants.every((participant) => participant.reasons.length === 0);
    if (conversationEligible) counts.eligibleConversations += 1;
    else counts.ineligibleConversations += 1;

    for (const participant of participants) {
      const { userId, role, reasons } = participant;
      const tenantId = id(conversation.tenantId);
      const conversationId = id(conversation._id);
      const userKey = id(userId);
      const sample = { conversationId, userId: userKey, role, reasons };
      if (!tenantId || !conversationId || !userKey || reasons.length) {
        counts.skippedIneligibleParticipants += 1;
        push(samples.ineligible, sample, sampleLimit);
        continue;
      }
      const existing = indexes.memberships.get(key(tenantId, conversationId, userId));
      if (!existing) {
        counts.plannedMembershipInserts += 1;
        push(samples.plannedInserts, sample, sampleLimit);
      } else if (existing.roleAtJoin !== role) {
        counts.roleMismatchMemberships += 1;
        push(samples.roleMismatch, { ...sample, existingRoleAtJoin: existing.roleAtJoin, existingStatus: existing.status }, sampleLimit);
      } else if (existing.status === "active") {
        counts.alreadyActiveEligible += 1;
        push(samples.alreadyActive, sample, sampleLimit);
      } else {
        counts.inactiveMembershipsPreserved += 1;
        push(samples.preservedInactive, { ...sample, existingStatus: existing.status }, sampleLimit);
      }
    }
  }

  // Active memberships for participants whose current relationship is no longer
  // valid are surfaced separately and are never silently deactivated here.
  for (const conversation of conversations) {
    if (!["parent_teacher", undefined, null].includes(conversation.type)) continue;
    const checks = [
      { userId: conversation.parentUserId, role: "parent", reasons: currentParentEligible(conversation, indexes) },
      { userId: conversation.teacherUserId, role: "teacher", reasons: currentTeacherEligible(conversation, indexes) },
    ];
    for (const participant of checks) {
      if (!participant.reasons.length) continue;
      const existing = indexes.memberships.get(key(conversation.tenantId, conversation._id, participant.userId));
      if (existing?.status === "active" && existing.roleAtJoin === participant.role) {
        counts.activeMembershipsNeedingReview += 1;
        push(samples.activeMembershipsNeedingReview, {
          conversationId: id(conversation._id), userId: id(participant.userId),
          role: participant.role, reasons: participant.reasons,
        }, sampleLimit);
      }
    }
  }

  return {
    summary: counts,
    samples,
    sampleLimit,
    samplesAreCapped: true,
    readOnly: true,
  };
}
