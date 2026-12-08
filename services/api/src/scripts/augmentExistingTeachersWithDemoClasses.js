import mongoose from "mongoose";
import { pathToFileURL } from "node:url";
import env from "../config/env.js";
import { assertSafeSeedTarget, fail } from "./demoSeedSafety.js";
import Tenant from "../models/Tenant.js";
import User from "../models/User.js";
import Staff from "../models/Staff.js";
import AcademicYear from "../models/AcademicYear.js";
import SchoolClass from "../models/SchoolClass.js";
// Register models referenced by populate() before any queries execute.
import "../models/Section.js";
import "../models/Student.js";
import Subject from "../models/Subject.js";
import Enrollment from "../models/Enrollment.js";
import TeacherAssignment from "../models/TeacherAssignment.js";
import TimetableEntry from "../models/TimetableEntry.js";
import AcademicSchedule from "../models/AcademicSchedule.js";
import { inferTeacherSpecialties, specialtyMatchesSubject } from "./demoTeacherSpecialties.js";
import { planDemoTimetable } from "./demoTimetablePlanner.js";

const BASE_GENERATOR = "jk-test-school-population-v1";
const TIMETABLE_GENERATOR = "jk-test-school-timetable-v1";
const GENERATOR = "jk-existing-teacher-demo-augmentation-v1";
const MAX_NEW_ASSIGNMENTS_PER_TEACHER = 3;
const registry = () => mongoose.connection.collection("test_school_teacher_augmentation_runs");
const baseRegistry = () => mongoose.connection.collection("test_school_population_runs");
const timetableRegistry = () => mongoose.connection.collection("test_school_timetable_runs");

const defaultPeriods = [
  { periodNumber: 1, label: "Period 1", startTime: "08:30", endTime: "09:15" },
  { periodNumber: 2, label: "Period 2", startTime: "09:15", endTime: "10:00" },
  { periodNumber: 3, label: "Period 3", startTime: "10:00", endTime: "10:45" },
  { periodNumber: 4, label: "Period 4", startTime: "11:00", endTime: "11:45" },
  { periodNumber: 5, label: "Period 5", startTime: "11:45", endTime: "12:30" },
  { periodNumber: 6, label: "Period 6", startTime: "13:00", endTime: "13:45" },
  { periodNumber: 7, label: "Period 7", startTime: "13:45", endTime: "14:30" },
  { periodNumber: 8, label: "Period 8", startTime: "14:30", endTime: "15:15" },
];
const defaultBreaks = [
  { label: "Short break", startTime: "10:45", endTime: "11:00" },
  { label: "Lunch break", startTime: "12:30", endTime: "13:00" },
];

function isAutomatedTestFixture(tenant) {
  const slug = String(tenant.slug ?? "").toLowerCase();
  const name = String(tenant.name ?? "").toLowerCase();
  return slug.startsWith("api-test-") || slug.startsWith("cert-") ||
    name.startsWith("api test school ") || /^certificate [ab] /.test(name);
}

function parseArgs(args) {
  const result = { dryRun: false };
  for (const arg of args) {
    if (arg === "--dry-run") result.dryRun = true;
    else fail("Unknown argument: " + arg);
  }
  return result;
}

function assignmentKey({ teacherId, subjectId, academicYearId, classId, sectionId }) {
  return [teacherId, subjectId, academicYearId, classId, sectionId || "all"].map((value) =>
    String(value?._id || value || "")
  ).join(":");
}

function roomFor(subjectName, classIndex) {
  return /science/i.test(subjectName) ? "Science Lab"
    : /computer/i.test(subjectName) ? "Computer Lab"
      : `Room ${101 + classIndex}`;
}

async function loadSchoolPlan(tenant, session = null) {
  const academicYear = await AcademicYear.findOne({
    tenantId: tenant._id, status: "active",
  }).sort({ startDate: -1 }).session(session || null).lean();
  if (!academicYear) throw new Error(`No active academic year exists for ${tenant.slug}.`);

  const baseRun = await baseRegistry().findOne({
    generator: BASE_GENERATOR, tenantId: tenant._id, status: "complete",
  }, session ? { session } : {});
  const timetableRun = await timetableRegistry().findOne({
    generator: TIMETABLE_GENERATOR, tenantId: tenant._id, status: "complete",
  }, session ? { session } : {});
  if (!baseRun || !timetableRun) throw new Error(`${tenant.slug} must have completed both J&K demo population and initial timetable seeding first.`);

  const admin = await User.findOne({
    tenantId: tenant._id, role: "school_admin", status: "active",
  }).select("_id").session(session || null).lean();
  if (!admin) throw new Error(`No active school administrator is available for ${tenant.slug}.`);

  const classes = await SchoolClass.find({
    tenantId: tenant._id, academicYearId: academicYear._id, status: "active", name: /^Demo /,
  }).select("_id name").session(session || null).lean();
  const classIds = classes.map((item) => item._id);
  const subjects = await Subject.find({
    tenantId: tenant._id, status: "active", name: /^Demo /,
  }).select("_id name code").session(session || null).lean();
  const subjectIds = subjects.map((item) => item._id);
  if (!classes.length || !subjects.length) throw new Error(`Demo classes or subjects are missing for ${tenant.slug}.`);

  const demoAssignments = await TeacherAssignment.find({
    tenantId: tenant._id, academicYearId: academicYear._id,
    classId: { $in: classIds }, subjectId: { $in: subjectIds }, status: "active",
  }).populate("teacherId", "firstName lastName email status")
    .populate("subjectId", "name code")
    .populate("classId", "name")
    .populate("sectionId", "name")
    .sort({ createdAt: 1, _id: 1 }).session(session || null).lean();
  const eligibleDemoAssignments = demoAssignments.filter((item) =>
    item.teacherId?.status === "active" && /^demo\.jk\.teacher\./i.test(item.teacherId.email || "")
  );
  if (!eligibleDemoAssignments.length) throw new Error(`No active generated demo-teacher assignments found for ${tenant.slug}.`);

  // Only staff and teacher accounts that existed before the base demo population qualify.
  const staff = await Staff.find({
    tenantId: tenant._id, employeeType: "teaching", employmentStatus: "active",
    createdAt: { $lt: baseRun.completedAt },
    email: { $not: /^demo\.jk\.teacher\./i },
    userId: { $ne: null },
  }).populate({
    path: "userId",
    match: {
      tenantId: tenant._id, role: "teacher", status: "active",
      createdAt: { $lt: baseRun.completedAt },
      email: { $not: /^demo\.jk\.teacher\./i },
    },
    select: "_id firstName lastName email role status createdAt",
  }).sort({ experienceYears: -1, createdAt: 1 }).session(session || null).lean();

  const existingTeachers = staff.filter((item) => item.userId?._id).map((item) => ({
    staffId: item._id,
    user: item.userId,
    name: [item.userId.firstName, item.userId.lastName].filter(Boolean).join(" "),
    specialties: inferTeacherSpecialties(item),
    qualification: item.qualification || "",
    department: item.department || "",
    designation: item.designation || "",
    experienceYears: item.experienceYears || 0,
  }));

  const existingAssignments = await TeacherAssignment.find({
    tenantId: tenant._id, academicYearId: academicYear._id,
  }).select("teacherId subjectId classId sectionId status").session(session || null).lean();
  const allAssignmentKeys = new Set(existingAssignments.map(assignmentKey));
  const workload = new Map();
  for (const item of existingAssignments.filter((entry) => entry.status === "active")) {
    const key = String(item.teacherId);
    workload.set(key, (workload.get(key) || 0) + 1);
  }

  const enrollments = await Enrollment.find({
    tenantId: tenant._id, academicYearId: academicYear._id, status: "active",
    classId: { $in: classIds },
  }).populate("studentId", "admissionNumber status").select("studentId classId sectionId")
    .session(session || null).lean();
  const demoEnrollments = enrollments.filter((item) =>
    item.studentId?.status === "active" && /^JKDEMO-/i.test(item.studentId.admissionNumber || "")
  );
  const rosterCounts = new Map();
  for (const enrollment of demoEnrollments) {
    const key = `${enrollment.classId}:${enrollment.sectionId || "all"}`;
    rosterCounts.set(key, (rosterCounts.get(key) || 0) + 1);
    const classKey = `${enrollment.classId}:all`;
    rosterCounts.set(classKey, (rosterCounts.get(classKey) || 0) + 0);
  }
  for (const schoolClass of classes) {
    const count = demoEnrollments.filter((item) => String(item.classId) === String(schoolClass._id)).length;
    rosterCounts.set(`${schoolClass._id}:all`, count);
  }

  const replacements = [];
  const addedByTeacher = new Map();
  const addedBySubject = new Map();
  const targetCount = Math.max(1, Math.ceil(eligibleDemoAssignments.length * 0.3));
  const teacherAddedCount = new Map();
  const assignmentCandidates = [...eligibleDemoAssignments].sort((a, b) =>
    String(a.subjectId.name).localeCompare(String(b.subjectId.name)) ||
    String(a.classId.name).localeCompare(String(b.classId.name)) ||
    String(a._id).localeCompare(String(b._id))
  );

  for (const assignment of assignmentCandidates) {
    if (replacements.length >= targetCount) break;
    const rosterKey = `${assignment.classId._id}:${assignment.sectionId?._id || "all"}`;
    const studentsInScope = rosterCounts.get(rosterKey) || 0;
    if (!studentsInScope) continue;
    const candidates = existingTeachers.filter((teacher) =>
      specialtyMatchesSubject(teacher.specialties, assignment.subjectId.name) &&
      (teacherAddedCount.get(String(teacher.user._id)) || 0) < MAX_NEW_ASSIGNMENTS_PER_TEACHER &&
      !allAssignmentKeys.has(assignmentKey({
        teacherId: teacher.user._id, subjectId: assignment.subjectId._id,
        academicYearId: academicYear._id, classId: assignment.classId._id,
        sectionId: assignment.sectionId?._id || null,
      }))
    ).sort((a, b) =>
      ((workload.get(String(a.user._id)) || 0) + (teacherAddedCount.get(String(a.user._id)) || 0)) -
        ((workload.get(String(b.user._id)) || 0) + (teacherAddedCount.get(String(b.user._id)) || 0)) ||
      b.experienceYears - a.experienceYears || String(a.user._id).localeCompare(String(b.user._id))
    );
    const selected = candidates[0];
    if (!selected) continue;
    replacements.push({
      oldAssignmentId: assignment._id,
      oldTeacher: assignment.teacherId.email,
      newTeacherId: selected.user._id,
      newTeacher: selected.name,
      newTeacherEmail: selected.user.email,
      staffId: selected.staffId,
      subject: assignment.subjectId.name,
      className: assignment.classId.name,
      sectionName: assignment.sectionId?.name || "All sections",
      studentsInScope,
      classId: assignment.classId._id,
      subjectId: assignment.subjectId._id,
      sectionId: assignment.sectionId?._id || null,
      academicYearId: academicYear._id,
    });
    const teacherKey = String(selected.user._id);
    teacherAddedCount.set(teacherKey, (teacherAddedCount.get(teacherKey) || 0) + 1);
    addedByTeacher.set(teacherKey, selected);
    addedBySubject.set(assignment.subjectId.name, (addedBySubject.get(assignment.subjectId.name) || 0) + 1);
    allAssignmentKeys.add(assignmentKey({
      teacherId: selected.user._id, subjectId: assignment.subjectId._id,
      academicYearId: academicYear._id, classId: assignment.classId._id,
      sectionId: assignment.sectionId?._id || null,
    }));
  }

  const replacementsByOldId = new Map(replacements.map((item) => [String(item.oldAssignmentId), item]));
  const virtualAssignments = replacements.map((replacement) => {
    const assignment = eligibleDemoAssignments.find((item) => String(item._id) === String(replacement.oldAssignmentId));
    const teacher = existingTeachers.find((item) => String(item.user._id) === String(replacement.newTeacherId));
    return { ...assignment, teacherId: { ...teacher.user, status: "active" } };
  });

  const schedule = await AcademicSchedule.findOne({
    tenantId: tenant._id, academicYearId: academicYear._id,
  }).session(session || null).lean();
  const periods = schedule?.periods?.length ? schedule.periods : defaultPeriods;
  if (periods.length < 5) throw new Error(`The bell schedule for ${tenant.slug} has fewer than five periods.`);

  const timetableEntries = await TimetableEntry.find({
    tenantId: tenant._id, academicYearId: academicYear._id, status: "active",
  }).populate({ path: "assignmentId", select: "teacherId classId subjectId" })
    .session(session || null).lean();
  const replacedAssignmentIds = new Set(replacements.map((item) => String(item.oldAssignmentId)));
  const preservedEntries = timetableEntries.filter((entry) =>
    !entry.assignmentId || !replacedAssignmentIds.has(String(entry.assignmentId._id || entry.assignmentId))
  );
  const classIndexes = new Map();
  const plannedAssignments = virtualAssignments.map((assignment) => {
    const classId = String(assignment.classId._id);
    if (!classIndexes.has(classId)) classIndexes.set(classId, classIndexes.size);
    return { ...assignment, room: roomFor(assignment.subjectId?.name || "", classIndexes.get(classId)) };
  });
  const plannedEntries = planDemoTimetable({
    assignments: plannedAssignments, periods, existingEntries: preservedEntries,
  });

  const teacherSummaries = [...addedByTeacher.entries()].map(([teacherId, teacher]) => {
    const teacherReplacements = replacements.filter((item) => String(item.newTeacherId) === teacherId);
    const studentIds = new Set();
    for (const item of teacherReplacements) {
      for (const enrollment of demoEnrollments) {
        if (String(enrollment.classId) !== String(item.classId)) continue;
        if (item.sectionId && String(enrollment.sectionId || "") !== String(item.sectionId)) continue;
        studentIds.add(String(enrollment.studentId._id));
      }
    }
    return {
      teacher: teacher.name, email: teacher.user.email,
      qualification: teacher.qualification, department: teacher.department,
      designation: teacher.designation, matchedSpecialties: teacher.specialties,
      newSubjectAssignments: teacherReplacements.length, demoStudentsInRoster: studentIds.size,
    };
  });

  return {
    academicYear, admin, classes, subjects, demoAssignments: eligibleDemoAssignments,
    existingTeachers, teachingStaffRecords: staff.length,
    staffWithoutEligibleTeacherAccount: staff.filter((item) => !item.userId).map((item) => ({
      name: [item.firstName, item.lastName].filter(Boolean).join(" "),
      email: item.email || "", qualification: item.qualification || "",
      department: item.department || "", designation: item.designation || "",
    })),
    replacements, plannedEntries, preservedEntries,
    existingTimetableEntries: timetableEntries.length,
    entriesToRebuild: timetableEntries.length - preservedEntries.length,
    activeDemoEnrollments: demoEnrollments.length,
    teacherSummaries,
    unmatchedStaff: existingTeachers.filter((teacher) => !teacher.specialties.length)
      .map((teacher) => ({ teacher: teacher.name, email: teacher.user.email, qualification: teacher.qualification, department: teacher.department, designation: teacher.designation })),
  };
}

async function main() {
  const options = parseArgs(process.argv.slice(2));
  const target = assertSafeSeedTarget({ nodeEnv: process.env.NODE_ENV, uri: env.mongoUri });
  await mongoose.connect(env.mongoUri);
  try {
    await registry().createIndex({ generator: 1, tenantId: 1 }, { unique: true, name: "unique_existing_teacher_demo_augmentation_per_school" });
    const allTenants = await Tenant.find({}).select("_id name slug status").sort({ name: 1 }).lean();
    const completedBase = await baseRegistry().find({ generator: BASE_GENERATOR, status: "complete" }).toArray();
    const completedBaseIds = new Set(completedBase.map((item) => String(item.tenantId)));
    const completedTimetables = await timetableRegistry().find({ generator: TIMETABLE_GENERATOR, status: "complete" }).toArray();
    const completedTimetableIds = new Set(completedTimetables.map((item) => String(item.tenantId)));
    const excludedFixtures = allTenants.filter(isAutomatedTestFixture);
    const schools = allTenants.filter((tenant) =>
      !isAutomatedTestFixture(tenant) && completedBaseIds.has(String(tenant._id)) &&
      completedTimetableIds.has(String(tenant._id))
    );
    if (!schools.length) fail("No eligible schools with completed demo data and initial timetables were found.");

    const previews = [];
    for (const tenant of schools) {
      const prior = await registry().findOne({ generator: GENERATOR, tenantId: tenant._id });
      if (prior?.status === "complete") {
        previews.push({ school: tenant.name, slug: tenant.slug, alreadyAugmented: true, previousSummary: prior.summary });
        continue;
      }
      if (prior) fail(`An earlier teacher augmentation for ${tenant.slug} is incomplete. Inspect it before retrying.`);
      const plan = await loadSchoolPlan(tenant);
      previews.push({
        school: tenant.name, slug: tenant.slug, academicYear: plan.academicYear.name,
        existingTeachingStaffRecordsBeforeDemoPopulation: plan.teachingStaffRecords,
        linkedActiveTeacherAccounts: plan.existingTeachers.length,
        staffWithoutEligibleTeacherAccount: plan.staffWithoutEligibleTeacherAccount,
        eligibleTeachersWithSpecialityMatches: plan.existingTeachers.filter((item) => item.specialties.length).length,
        unmatchedExistingTeachers: plan.unmatchedStaff,
        activeDemoAssignments: plan.demoAssignments.length,
        activeDemoStudentEnrollments: plan.activeDemoEnrollments,
        proposedTeacherChanges: plan.replacements,
        teacherRosterImpact: plan.teacherSummaries,
        existingTimetableEntries: plan.existingTimetableEntries,
        generatedDemoEntriesToRebuild: plan.entriesToRebuild,
        projectedNewTimetableEntries: plan.plannedEntries.length,
        safeguards: [
          "only linked active teaching staff and teacher accounts created before the base demo population are eligible",
          "subject matching uses qualification, department and designation",
          "at most 30% of demo assignments are reassigned, with a maximum of three new assignments per existing teacher",
          "only generated demo teacher assignments are deactivated; historical records remain",
          "only timetable entries attached to generated demo assignments are deactivated and regenerated",
          "existing non-demo timetable entries and the school bell schedule are preserved",
          "active demo student enrollments are not changed",
          "one transaction and one augmentation run per school",
        ],
      });
    }

    if (options.dryRun) {
      console.log(JSON.stringify({
        mode: "dry-run",
        target: { host: target.host, database: target.database, kind: target.kind },
        schools: previews,
        excludedAutomatedTestFixtures: excludedFixtures.map(({ name, slug }) => ({ name, slug })),
      }, null, 2));
      return;
    }

    const summaries = [];
    for (const tenant of schools) {
      const prior = await registry().findOne({ generator: GENERATOR, tenantId: tenant._id });
      if (prior?.status === "complete") {
        summaries.push({ school: tenant.name, skipped: true, reason: "teacher augmentation already completed" });
        continue;
      }
      if (prior) fail(`An earlier teacher augmentation for ${tenant.slug} is registered. Inspect it before retrying.`);

      const session = await mongoose.startSession();
      try {
        let summary;
        await session.withTransaction(async () => {
          await registry().insertOne({
            generator: GENERATOR, tenantId: tenant._id, schoolName: tenant.name,
            status: "in_progress", startedAt: new Date(),
          }, { session });
          const plan = await loadSchoolPlan(tenant, session);
          const replacementAssignmentIds = [];
          for (const replacement of plan.replacements) {
            const oldAssignment = await TeacherAssignment.findOneAndUpdate({
              _id: replacement.oldAssignmentId, tenantId: tenant._id, status: "active",
            }, { $set: { status: "inactive" } }, { new: true, session });
            if (!oldAssignment) throw new Error(`Demo assignment ${replacement.oldAssignmentId} changed during augmentation.`);
            const [createdAssignment] = await TeacherAssignment.create([{
              tenantId: tenant._id, teacherId: replacement.newTeacherId,
              subjectId: replacement.subjectId, academicYearId: replacement.academicYearId,
              classId: replacement.classId, sectionId: replacement.sectionId,
              status: "active", assignedBy: plan.admin._id,
            }], { session });
            replacementAssignmentIds.push(createdAssignment._id);
          }

          if (plan.replacements.length) {
            await TimetableEntry.updateMany({
              tenantId: tenant._id, academicYearId: plan.academicYear._id,
              assignmentId: { $in: plan.replacements.map((item) => item.oldAssignmentId) }, status: "active",
            }, { $set: { status: "inactive" } }, { session });
          }

          const activeAssignments = await TeacherAssignment.find({
            tenantId: tenant._id, academicYearId: plan.academicYear._id,
            classId: { $in: plan.classes.map((item) => item._id) },
            subjectId: { $in: plan.subjects.map((item) => item._id) }, status: "active",
          }).populate("teacherId", "firstName lastName email status")
            .populate("subjectId", "name code")
            .populate("classId", "name")
            .populate("sectionId", "name")
            .sort({ createdAt: 1, _id: 1 }).session(session).lean();
          const activeDemoAssignments = activeAssignments.filter((item) =>
            replacementAssignmentIds.some((id) => String(id) === String(item._id)) &&
            item.teacherId?.status === "active"
          );
          const remainingEntries = await TimetableEntry.find({
            tenantId: tenant._id, academicYearId: plan.academicYear._id, status: "active",
          }).populate({ path: "assignmentId", select: "teacherId" }).session(session).lean();
          const classIndexes = new Map();
          const entriesToCreate = activeDemoAssignments.map((assignment) => {
            const classId = String(assignment.classId._id);
            if (!classIndexes.has(classId)) classIndexes.set(classId, classIndexes.size);
            return { ...assignment, room: roomFor(assignment.subjectId?.name || "", classIndexes.get(classId)) };
          });
          const currentSchedule = await AcademicSchedule.findOne({
            tenantId: tenant._id, academicYearId: plan.academicYear._id,
          }).session(session).lean();
          const currentPeriods = currentSchedule?.periods?.length ? currentSchedule.periods : defaultPeriods;
          const planned = planDemoTimetable({
            assignments: entriesToCreate, periods: currentPeriods, existingEntries: remainingEntries,
          });
          if (planned.length) await TimetableEntry.insertMany(planned, { ordered: true, session });

          summary = {
            school: tenant.name, slug: tenant.slug, academicYear: plan.academicYear.name,
            existingTeachersMatched: plan.teacherSummaries.length,
            assignmentsReassigned: plan.replacements.length,
            teachers: plan.teacherSummaries,
            generatedTeacherAssignmentsDeactivated: plan.replacements.length,
            timetableEntriesDeactivated: plan.entriesToRebuild,
            timetableEntriesCreated: planned.length,
            activeTimetableEntries: remainingEntries.length + planned.length,
            activeDemoStudentEnrollments: plan.activeDemoEnrollments,
          };
          await registry().updateOne(
            { generator: GENERATOR, tenantId: tenant._id },
            { $set: { status: "complete", summary, completedAt: new Date() } },
            { session },
          );
        });
        summaries.push(summary);
      } finally {
        await session.endSession();
      }
    }
    console.log(JSON.stringify({
      target: { host: target.host, database: target.database, kind: target.kind },
      schoolCount: schools.length, schools: summaries,
      excludedAutomatedTestFixtures: excludedFixtures.map(({ name, slug }) => ({ name, slug })),
    }, null, 2));
  } finally {
    await mongoose.disconnect();
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((error) => {
    console.error("Existing-teacher demo augmentation failed:", error.message);
    process.exitCode = 1;
  });
}
