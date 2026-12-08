import mongoose from "mongoose";
import { pathToFileURL } from "node:url";
import env from "../config/env.js";
import { assertSafeSeedTarget, fail } from "./demoSeedSafety.js";
import Tenant from "../models/Tenant.js";
import User from "../models/User.js";
import AcademicYear from "../models/AcademicYear.js";
import AcademicSchedule from "../models/AcademicSchedule.js";
import TeacherAssignment from "../models/TeacherAssignment.js";
// Register every referenced model before Mongoose populate() resolves refs.
import Subject from "../models/Subject.js";
import SchoolClass from "../models/SchoolClass.js";
import Section from "../models/Section.js";
import TimetableEntry from "../models/TimetableEntry.js";
import { planDemoTimetable } from "./demoTimetablePlanner.js";

const BASE_GENERATOR = "jk-test-school-population-v1";
const GENERATOR = "jk-test-school-timetable-v1";
const registry = () => mongoose.connection.collection("test_school_timetable_runs");
const baseRegistry = () => mongoose.connection.collection("test_school_population_runs");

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

async function loadSchoolPlan(tenant, session) {
  const academicYear = await AcademicYear.findOne({
    tenantId: tenant._id, status: "active",
  }).sort({ startDate: -1 }).session(session || null);
  if (!academicYear) throw new Error(`No active academic year exists for ${tenant.slug}.`);

  const teachers = await User.find({
    tenantId: tenant._id, role: "teacher", status: "active",
    email: /^demo\.jk\.teacher\.\d{3}@seed\.school-erp\.test$/i,
  }).select("_id email").session(session || null).lean();
  if (!teachers.length) throw new Error(`No active J&K demo teachers found for ${tenant.slug}.`);

  const assignments = await TeacherAssignment.find({
    tenantId: tenant._id, academicYearId: academicYear._id,
    teacherId: { $in: teachers.map((teacher) => teacher._id) }, status: "active",
  })
    .populate("teacherId", "firstName lastName email status")
    .populate("subjectId", "name code")
    .populate("classId", "name")
    .populate("sectionId", "name")
    .sort({ createdAt: 1, _id: 1 })
    .session(session || null)
    .lean();
  const demoAssignments = assignments.filter((assignment) =>
    /^Demo /.test(assignment.classId?.name || "") &&
    /^Demo /.test(assignment.subjectId?.name || "") &&
    assignment.teacherId?.status === "active"
  );
  if (!demoAssignments.length) throw new Error(`No active demo teacher assignments found for ${tenant.slug}.`);

  const admin = await User.findOne({
    tenantId: tenant._id, role: "school_admin", status: "active",
  }).select("_id").session(session || null).lean();
  if (!admin) throw new Error(`No active school administrator is available to own the timetable for ${tenant.slug}.`);

  const schedule = await AcademicSchedule.findOne({
    tenantId: tenant._id, academicYearId: academicYear._id,
  }).session(session || null);
  const periods = schedule?.periods?.length ? schedule.periods : defaultPeriods;
  if (periods.length < 5) {
    throw new Error(`The configured bell schedule for ${tenant.slug} has fewer than five periods. Update it before generating the demo timetable.`);
  }
  return { academicYear, teachers, assignments: demoAssignments, admin, schedule, periods };
}

async function main() {
  const options = parseArgs(process.argv.slice(2));
  const target = assertSafeSeedTarget({ nodeEnv: process.env.NODE_ENV, uri: env.mongoUri });
  await mongoose.connect(env.mongoUri);
  try {
    await registry().createIndex({ generator: 1, tenantId: 1 }, { unique: true, name: "unique_demo_timetable_run_per_tenant" });
    const allTenants = await Tenant.find({}).select("_id name slug status").sort({ name: 1 }).lean();
    const completedBase = await baseRegistry().find({ generator: BASE_GENERATOR, status: "complete" }).toArray();
    const completedBaseIds = new Set(completedBase.map((item) => String(item.tenantId)));
    const excludedFixtures = allTenants.filter(isAutomatedTestFixture);
    const schools = allTenants.filter((tenant) =>
      !isAutomatedTestFixture(tenant) && completedBaseIds.has(String(tenant._id))
    );
    if (!schools.length) fail("No eligible schools with a completed J&K demo population were found.");

    if (options.dryRun) {
      const completedRuns = await registry().find({ generator: GENERATOR, status: "complete" }).toArray();
      const completedIds = new Set(completedRuns.map((item) => String(item.tenantId)));
      const previews = [];
      for (const tenant of schools) {
        const plan = await loadSchoolPlan(tenant);
        const existing = await TimetableEntry.countDocuments({
          tenantId: tenant._id, academicYearId: plan.academicYear._id, status: "active",
        });
        previews.push({
          school: tenant.name, slug: tenant.slug, academicYear: plan.academicYear.name,
          activeDemoTeachers: plan.teachers.length, activeDemoAssignments: plan.assignments.length,
          activeTimetableEntriesAlreadyPresent: existing,
          estimatedNewEntries: plan.assignments.length * 5,
          alreadyPopulated: completedIds.has(String(tenant._id)),
          bellSchedule: plan.schedule?.periods?.length ? "existing school schedule" : "standard 8-period demo schedule will be created",
        });
      }
      console.log(JSON.stringify({
        mode: "dry-run",
        target: { host: target.host, database: target.database, kind: target.kind },
        schools: previews,
        excludedAutomatedTestFixtures: excludedFixtures.map(({ name, slug }) => ({ name, slug })),
        safeguards: [
          "NODE_ENV=test and MONGO_TEST_URI only",
          "only schools with a completed J&K demo population are eligible",
          "only demo teacher assignments and Demo classes/subjects are scheduled",
          "existing bell schedules are preserved",
          "teacher and class period conflicts are avoided",
          "one transaction and one run per tenant",
          "no student, teacher, guardian, class, enrollment or assignment records are created or overwritten",
        ],
      }, null, 2));
      return;
    }

    const summaries = [];
    for (const tenant of schools) {
      const prior = await registry().findOne({ generator: GENERATOR, tenantId: tenant._id });
      if (prior?.status === "complete") {
        summaries.push({ school: tenant.name, slug: tenant.slug, skipped: true, reason: "timetable already populated" });
        continue;
      }
      if (prior) fail(`A timetable population attempt for ${tenant.slug} is already registered. Inspect it before retrying.`);

      const session = await mongoose.startSession();
      try {
        let summary;
        await session.withTransaction(async () => {
          await registry().insertOne({
            generator: GENERATOR, tenantId: tenant._id, schoolName: tenant.name,
            status: "in_progress", startedAt: new Date(),
          }, { session });
          const plan = await loadSchoolPlan(tenant, session);
          if (!plan.schedule) {
            plan.schedule = await AcademicSchedule.create([{
              tenantId: tenant._id, academicYearId: plan.academicYear._id,
              periods: defaultPeriods, breaks: defaultBreaks, updatedBy: plan.admin._id,
            }], { session }).then((items) => items[0]);
          } else if (!plan.schedule.periods?.length) {
            plan.schedule.periods = defaultPeriods;
            plan.schedule.breaks = defaultBreaks;
            plan.schedule.updatedBy = plan.admin._id;
            await plan.schedule.save({ session });
          }

          const existingEntries = await TimetableEntry.find({
            tenantId: tenant._id, academicYearId: plan.academicYear._id, status: "active",
          }).populate({ path: "assignmentId", select: "teacherId" }).session(session).lean();
          const classIndexes = new Map();
          const entriesToCreate = plan.assignments.map((assignment) => {
            const classId = String(assignment.classId._id);
            if (!classIndexes.has(classId)) classIndexes.set(classId, classIndexes.size);
            const subjectName = assignment.subjectId?.name || "";
            const room = /science/i.test(subjectName) ? "Science Lab"
              : /computer/i.test(subjectName) ? "Computer Lab"
                : `Room ${101 + classIndexes.get(classId)}`;
            return { ...assignment, room };
          });
          const planned = planDemoTimetable({
            assignments: entriesToCreate, periods: plan.schedule.periods,
            existingEntries,
          });
          if (planned.length) await TimetableEntry.insertMany(planned, { ordered: true, session });
          summary = {
            school: tenant.name, slug: tenant.slug, academicYear: plan.academicYear.name,
            teachers: plan.teachers.length, assignments: plan.assignments.length,
            entriesCreated: planned.length, activeTimetableEntries: existingEntries.length + planned.length,
            daysScheduled: ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday"],
            periodsPerAssignmentPerWeek: 5,
            bellPeriods: plan.schedule.periods.length,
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
    console.error("J&K demo timetable population failed:", error.message);
    process.exitCode = 1;
  });
}
