import User from "../models/User.js";
import Student from "../models/Student.js";
import Guardian from "../models/Guardian.js";
import StudentGuardian from "../models/StudentGuardian.js";
import Enrollment from "../models/Enrollment.js";
import TeacherAssignment from "../models/TeacherAssignment.js";
import Staff from "../models/Staff.js";
import SchoolClass from "../models/SchoolClass.js";
import Section from "../models/Section.js";
import { getConversationPolicy } from "./messagingAuthorizationService.js";

const STAFF_ROLES = ["school_admin", "principal", "teacher", "accountant", "librarian", "transport_manager"];

const id = (value) => String(value || "");
const uniqueByUser = (items) => {
  const seen = new Set();
  return items.filter((item) => {
    const key = id(item.userId);
    if (!key || seen.has(key)) return false;
    seen.add(key);
    return true;
  });
};

export function isRecipientRoleAllowed({ senderRole, recipientRole, policy = {} }) {
  if (!senderRole || !recipientRole || senderRole === "platform_admin" || recipientRole === "platform_admin") return false;

  if (senderRole === "student") {
    return policy.messagingEnabled !== false
      && policy.studentMessagingEnabled === true
      && (policy.studentAllowedRecipientRoles || ["teacher"]).includes(recipientRole);
  }
  if (senderRole === "parent") return recipientRole === "teacher";
  if (senderRole === "teacher") {
    if (STAFF_ROLES.includes(recipientRole)) return true;
    if (recipientRole === "parent") return true;
    return recipientRole === "student"
      && policy.messagingEnabled !== false
      && policy.studentMessagingEnabled === true
      && (policy.studentAllowedRecipientRoles || ["teacher"]).includes("teacher");
  }
  if (STAFF_ROLES.includes(senderRole)) return STAFF_ROLES.includes(recipientRole);
  return false;
}

function recipient(user, role, studentIds = []) {
  return {
    userId: user._id,
    role,
    firstName: user.firstName,
    lastName: user.lastName,
    studentIds: [...new Set(studentIds.map(id))],
  };
}

/**
 * Resolves only recipients with a current, school-scoped relationship.
 * This is discovery, not authorization: conversation creation and every later
 * operation must independently revalidate membership, policy and relationship.
 */
export async function resolveMessagingRecipients({ tenantId, userId, role }) {
  if (!tenantId || !userId || !role || role === "platform_admin") return [];
  const sender = await User.findOne({ _id: userId, tenantId, role, status: "active" }).select("_id").lean();
  if (!sender) return [];
  if (["accountant", "librarian", "transport_manager"].includes(role)) {
    const staffRecord = await Staff.exists({ tenantId, userId, employmentStatus: { $in: ["active", "on_leave"] } });
    if (!staffRecord) return [];
  }
  const policy = await getConversationPolicy(tenantId);
  if (!policy || policy.messagingEnabled === false) return [];

  if (role === "student") {
    if (policy.studentMessagingEnabled !== true) return [];
    const student = await Student.findOne({
      tenantId, userId, status: "active",
    }).select("_id").lean();
    if (!student) return [];
    const enrollment = await Enrollment.findOne({
      tenantId, studentId: student._id, status: "active",
    }).select("classId sectionId academicYearId").lean();
    if (!enrollment) return [];

    const allowedRoles = (policy.studentAllowedRecipientRoles || ["teacher"])
      .filter((candidate) => isRecipientRoleAllowed({ senderRole: role, recipientRole: candidate, policy }));
    const recipients = [];
    if (allowedRoles.includes("teacher")) {
      const assignments = await TeacherAssignment.find({
        tenantId, classId: enrollment.classId, academicYearId: enrollment.academicYearId,
        status: "active",
        ...(enrollment.sectionId
          ? { $or: [{ sectionId: null }, { sectionId: enrollment.sectionId }] }
          : { sectionId: null }),
      }).distinct("teacherId");
      const teachers = assignments.length ? await User.find({
        _id: { $in: assignments }, tenantId, role: "teacher", status: "active",
      }).select("_id firstName lastName").lean() : [];
      recipients.push(...teachers.map((user) => recipient(user, "teacher", [student._id])));
    }
    for (const recipientRole of ["principal", "school_admin"]) {
      if (!allowedRoles.includes(recipientRole)) continue;
      const users = await User.find({ tenantId, role: recipientRole, status: "active" })
        .select("_id firstName lastName").lean();
      recipients.push(...users.map((user) => recipient(user, recipientRole, [student._id])));
    }
    return uniqueByUser(recipients);
  }

  if (role === "parent") {
    const guardian = await Guardian.findOne({ tenantId, userId, status: "active" }).select("_id").lean();
    if (!guardian) return [];
    const links = await StudentGuardian.find({
      tenantId, guardianId: guardian._id, status: "active", receivesCommunication: true,
    }).select("studentId").lean();
    const studentIds = links.map((link) => link.studentId);
    if (!studentIds.length) return [];
    const [students, enrollments] = await Promise.all([
      Student.find({ tenantId, _id: { $in: studentIds }, status: "active" }).select("_id").lean(),
      Enrollment.find({ tenantId, studentId: { $in: studentIds }, status: "active" })
        .select("studentId classId sectionId academicYearId").lean(),
    ]);
    const activeStudentIds = new Set(students.map((student) => id(student._id)));
    const eligibleEnrollments = enrollments.filter((item) => activeStudentIds.has(id(item.studentId)));
    const assignmentFilters = eligibleEnrollments.map((item) => ({
      classId: item.classId, academicYearId: item.academicYearId,
      ...(item.sectionId ? { $or: [{ sectionId: null }, { sectionId: item.sectionId }] } : { sectionId: null }),
    }));
    const assignments = assignmentFilters.length ? await TeacherAssignment.find({
      tenantId, status: "active", $or: assignmentFilters,
    }).select("teacherId classId sectionId academicYearId").lean() : [];
    const matchedStudents = new Map();
    for (const assignment of assignments) {
      for (const enrollment of eligibleEnrollments) {
        if (id(enrollment.classId) !== id(assignment.classId)
          || id(enrollment.academicYearId) !== id(assignment.academicYearId)
          || (assignment.sectionId && id(enrollment.sectionId) !== id(assignment.sectionId))) continue;
        const key = id(assignment.teacherId);
        matchedStudents.set(key, [...(matchedStudents.get(key) || []), enrollment.studentId]);
      }
    }
    const teacherIds = [...matchedStudents.keys()];
    const teachers = teacherIds.length ? await User.find({
      _id: { $in: teacherIds }, tenantId, role: "teacher", status: "active",
    }).select("_id firstName lastName").lean() : [];
    return teachers.map((user) => recipient(user, "teacher", matchedStudents.get(id(user._id)) || []));
  }

  if (role === "teacher") {
    const assignments = await TeacherAssignment.find({ tenantId, teacherId: userId, status: "active" })
      .select("classId sectionId academicYearId").lean();
    const enrollments = assignments.length ? await Enrollment.find({
      tenantId, status: "active",
      $or: assignments.map((item) => ({
        classId: item.classId, academicYearId: item.academicYearId,
        ...(item.sectionId ? { sectionId: item.sectionId } : {}),
      })),
    }).select("studentId classId sectionId academicYearId").lean() : [];
    const students = await Student.find({
      tenantId, status: "active", _id: { $in: enrollments.map((item) => item.studentId) },
    }).select("_id userId").lean();
    const activeStudentIds = new Set(students.map((item) => id(item._id)));
    const eligibleEnrollments = enrollments.filter((item) => activeStudentIds.has(id(item.studentId)));
    const links = await StudentGuardian.find({
      tenantId, studentId: { $in: eligibleEnrollments.map((item) => item.studentId) },
      status: "active", receivesCommunication: true,
    }).select("studentId guardianId").lean();
    const guardianIds = [...new Set(links.map((item) => id(item.guardianId)))];
    const guardians = guardianIds.length ? await Guardian.find({
      tenantId, _id: { $in: guardianIds }, status: "active", userId: { $ne: null },
    }).select("_id userId").lean() : [];
    const guardianById = new Map(guardians.map((item) => [id(item._id), item]));
    const parentStudentMap = new Map();
    for (const link of links) {
      const guardian = guardianById.get(id(link.guardianId));
      if (!guardian) continue;
      const key = id(guardian.userId);
      parentStudentMap.set(key, [...(parentStudentMap.get(key) || []), link.studentId]);
    }
    const parents = parentStudentMap.size ? await User.find({
      _id: { $in: [...parentStudentMap.keys()] }, tenantId, role: "parent", status: "active",
    }).select("_id firstName lastName").lean() : [];
    const results = parents.map((user) => recipient(user, "parent", parentStudentMap.get(id(user._id)) || []));

    // Teachers can also contact other active school staff independently of
    // their classroom assignments. Non-teaching staff must have an active
    // Staff employment record; platform administrators are never candidates.
    const staffCandidates = await User.find({
      tenantId, status: "active",
      role: { $in: STAFF_ROLES },
      _id: { $ne: userId },
    }).select("_id role firstName lastName").lean();
    const nonTeachingIds = staffCandidates
      .filter((item) => !["teacher", "principal", "school_admin"].includes(item.role))
      .map((item) => item._id);
    const linkedStaffIds = nonTeachingIds.length ? await Staff.find({
      tenantId, userId: { $in: nonTeachingIds },
      employmentStatus: { $in: ["active", "on_leave"] },
    }).distinct("userId") : [];
    const eligibleStaffIds = new Set([
      ...staffCandidates
        .filter((item) => ["teacher", "principal", "school_admin"].includes(item.role))
        .map((item) => id(item._id)),
      ...linkedStaffIds.map(id),
    ]);
    results.push(...staffCandidates
      .filter((item) => eligibleStaffIds.has(id(item._id)))
      .map((item) => recipient(item, item.role)));

    if (policy.studentMessagingEnabled === true
      && (policy.studentAllowedRecipientRoles || ["teacher"]).includes("teacher")) {
      const studentUsers = students.filter((item) => item.userId);
      const linkedUsers = studentUsers.length ? await User.find({
        _id: { $in: studentUsers.map((item) => item.userId) }, tenantId, role: "student", status: "active",
      }).select("_id firstName lastName").lean() : [];
      const studentIdsByUser = new Map(studentUsers.map((item) => [id(item.userId), [item._id]]));
      results.push(...linkedUsers.map((user) => recipient(user, "student", studentIdsByUser.get(id(user._id)) || [])));
    }
    return uniqueByUser(results);
  }

  if (STAFF_ROLES.includes(role)) {
    const candidates = await User.find({
      tenantId, status: "active", role: { $in: STAFF_ROLES },
      _id: { $ne: userId },
    }).select("_id role firstName lastName").lean();
    const nonTeachingIds = candidates.filter((item) => item.role !== "teacher"
      && item.role !== "principal" && item.role !== "school_admin").map((item) => item._id);
    const linkedStaff = nonTeachingIds.length ? await Staff.find({
      tenantId, userId: { $in: nonTeachingIds }, employmentStatus: { $in: ["active", "on_leave"] },
    }).distinct("userId") : [];
    const allowedIds = new Set([
      ...candidates.filter((item) => ["teacher", "principal", "school_admin"].includes(item.role)).map((item) => id(item._id)),
      ...linkedStaff.map(id),
    ]);
    return candidates.filter((item) => allowedIds.has(id(item._id)))
      .map((item) => recipient(item, item.role));
  }

  return [];
}


/**
 * Returns the current teacher's assigned student audience grouped by class and
 * section. This discovery path deliberately does not require student login
 * accounts or enable student-initiated private messaging.
 */
export async function resolveTeacherAssignedStudentGroups({ tenantId, userId, role }) {
  if (!tenantId || !userId || role !== "teacher") return [];
  const teacher = await User.findOne({ _id: userId, tenantId, role: "teacher", status: "active" })
    .select("_id").lean();
  if (!teacher) return [];
  const policy = await getConversationPolicy(tenantId);

  const assignments = await TeacherAssignment.find({
    tenantId, teacherId: userId, status: "active",
  }).select("classId sectionId academicYearId").lean();
  if (!assignments.length) return [];

  const enrollmentFilters = assignments.map((assignment) => ({
    classId: assignment.classId,
    academicYearId: assignment.academicYearId,
    ...(assignment.sectionId ? { sectionId: assignment.sectionId } : {}),
  }));
  const enrollments = await Enrollment.find({
    tenantId, status: "active", $or: enrollmentFilters,
  }).select("studentId classId sectionId academicYearId").lean();
  if (!enrollments.length) return [];

  const classes = await SchoolClass.find({
    tenantId, status: "active",
    _id: { $in: assignments.map((item) => item.classId) },
  }).select("_id name academicYearId sortOrder").lean();
  const classById = new Map(classes.map((item) => [id(item._id), item]));
  const validEnrollments = enrollments.filter((enrollment) => assignments.some((assignment) =>
    id(assignment.classId) === id(enrollment.classId)
    && id(assignment.academicYearId) === id(enrollment.academicYearId)
    && (!assignment.sectionId || id(assignment.sectionId) === id(enrollment.sectionId))
    && classById.has(id(enrollment.classId))));
  const studentIds = [...new Set(validEnrollments.map((item) => id(item.studentId)))];
  const students = studentIds.length ? await Student.find({
    tenantId, status: "active", _id: { $in: studentIds },
  }).select("_id userId firstName lastName admissionNumber").lean() : [];
  const studentById = new Map(students.map((item) => [id(item._id), item]));
  const studentMessagingEnabled = policy?.messagingEnabled !== false
    && policy?.studentMessagingEnabled === true
    && (policy?.studentAllowedRecipientRoles || ["teacher"]).includes("teacher");
  const studentUserIds = studentMessagingEnabled ? students.map((item) => item.userId).filter(Boolean) : [];
  const [studentAccounts, guardianLinks] = await Promise.all([
    studentUserIds.length ? User.find({
      _id: { $in: studentUserIds }, tenantId, role: "student", status: "active",
    }).select("_id firstName lastName").lean() : [],
    // Load every relationship so the UI can distinguish "no guardian"
    // from a registered guardian who is inactive or not opted into messaging.
    StudentGuardian.find({
      tenantId, studentId: { $in: students.map((item) => item._id) },
    }).select("studentId guardianId isPrimary createdAt status receivesCommunication").sort({ isPrimary: -1, createdAt: 1 }).lean(),
  ]);
  const studentAccountById = new Map(studentAccounts.map((item) => [id(item._id), item]));
  const guardianIds = [...new Set(guardianLinks.map((item) => id(item.guardianId)))];
  const guardians = guardianIds.length ? await Guardian.find({
    tenantId, _id: { $in: guardianIds },
  }).select("_id userId firstName lastName emailVerifiedAt status").lean() : [];
  const guardianById = new Map(guardians.map((item) => [id(item._id), item]));
  const parentUserIds = guardians.map((item) => item.userId).filter(Boolean);
  const parentUsers = parentUserIds.length ? await User.find({
    _id: { $in: parentUserIds }, tenantId, role: "parent", status: "active",
  }).select("_id firstName lastName").lean() : [];
  const parentById = new Map(parentUsers.map((item) => [id(item._id), item]));
  const guardianStatsByStudent = new Map();
  const guardianRecordsByStudent = new Map();
  const guardianRecipientByStudent = new Map();
  const guardianRecipientsByStudent = new Map();
  for (const link of guardianLinks) {
    const guardian = guardianById.get(id(link.guardianId));
    if (!guardian) continue;
    const stats = guardianStatsByStudent.get(id(link.studentId)) || {
      guardianCount: 0, activeGuardianCount: 0, communicationEligibleGuardianCount: 0,
      linkedGuardianCount: 0, verifiedGuardianCount: 0,
    };
    stats.guardianCount += 1;
    if (link.status === "active" && guardian.status === "active") stats.activeGuardianCount += 1;
    if (guardian.emailVerifiedAt) stats.verifiedGuardianCount += 1;
    const eligibleForMessaging = link.status === "active"
      && link.receivesCommunication === true && guardian.status === "active";
    if (eligibleForMessaging) stats.communicationEligibleGuardianCount += 1;
    const parent = eligibleForMessaging && guardian.userId
      ? parentById.get(id(guardian.userId)) : null;
    const records = guardianRecordsByStudent.get(id(link.studentId)) || [];
    records.push({
      guardianId: guardian._id,
      firstName: guardian.firstName,
      lastName: guardian.lastName,
      relationship: link.relationship,
      relationshipStatus: link.status,
      guardianStatus: guardian.status,
      receivesCommunication: link.receivesCommunication === true,
      userId: parent?._id || null,
    });
    guardianRecordsByStudent.set(id(link.studentId), records);
    if (parent) {
      stats.linkedGuardianCount += 1;
      if (!guardianRecipientByStudent.has(id(link.studentId))) guardianRecipientByStudent.set(id(link.studentId), parent);
      const recipients = guardianRecipientsByStudent.get(id(link.studentId)) || [];
      if (!recipients.some((item) => id(item._id) === id(parent._id))) recipients.push(parent);
      guardianRecipientsByStudent.set(id(link.studentId), recipients);
    }
    guardianStatsByStudent.set(id(link.studentId), stats);
  }
  for (const student of students) {
    const account = studentAccountById.get(id(student.userId));
    const guardian = guardianRecipientByStudent.get(id(student._id));
    const recipientAccount = account || guardian;
    const linkedParentRecipients = guardianRecipientsByStudent.get(id(student._id)) || [];
    student.messagingRecipients = [
      ...(account ? [{ userId: account._id, role: "student", firstName: account.firstName, lastName: account.lastName }] : []),
      ...linkedParentRecipients.map((parent) => ({
        userId: parent._id, role: "parent", firstName: parent.firstName, lastName: parent.lastName,
      })),
    ];
    student.messagingRecipient = student.messagingRecipients[0] || null;
    Object.assign(student, guardianStatsByStudent.get(id(student._id)) || {
      guardianCount: 0, activeGuardianCount: 0, communicationEligibleGuardianCount: 0,
      linkedGuardianCount: 0, verifiedGuardianCount: 0,
    });
    student.guardianRecords = guardianRecordsByStudent.get(id(student._id)) || [];
  }
  const sectionIds = [...new Set(validEnrollments.map((item) => id(item.sectionId)).filter(Boolean))];
  const sections = sectionIds.length ? await Section.find({
    tenantId, status: "active", _id: { $in: sectionIds },
  }).select("_id classId name").lean() : [];
  const sectionById = new Map(sections.map((item) => [id(item._id), item]));

  const groups = new Map();
  for (const enrollment of validEnrollments) {
    const student = studentById.get(id(enrollment.studentId));
    const schoolClass = classById.get(id(enrollment.classId));
    if (!student || !schoolClass) continue;
    const sectionId = enrollment.sectionId ? id(enrollment.sectionId) : "";
    const section = sectionId ? sectionById.get(sectionId) : null;
    if (sectionId && (!section || id(section.classId) !== id(schoolClass._id))) continue;
    const key = id(schoolClass._id) + ":" + sectionId;
    if (!groups.has(key)) groups.set(key, {
      classId: schoolClass._id,
      className: schoolClass.name,
      academicYearId: enrollment.academicYearId,
      sectionId: enrollment.sectionId || null,
      sectionName: section?.name || "Unsectioned",
      students: [],
    });
    const group = groups.get(key);
    if (!group.students.some((item) => id(item._id) === id(student._id))) {
      group.students.push(student);
    }
  }

  return [...groups.values()]
    .sort((a, b) => a.className.localeCompare(b.className) || a.sectionName.localeCompare(b.sectionName))
    .map((group) => ({ ...group, students: group.students.sort((a, b) =>
      [a.firstName, a.lastName].filter(Boolean).join(" ").localeCompare([b.firstName, b.lastName].filter(Boolean).join(" "))) }));
}
