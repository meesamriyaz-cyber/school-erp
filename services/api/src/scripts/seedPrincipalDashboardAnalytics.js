import mongoose from "mongoose";
import { randomBytes } from "node:crypto";
import { pathToFileURL } from "node:url";
import env from "../config/env.js";
import { assertSafeSeedTarget, fail } from "./demoSeedSafety.js";
import Tenant from "../models/Tenant.js";
import User from "../models/User.js";
import Student from "../models/Student.js";
import AcademicYear from "../models/AcademicYear.js";
import SchoolClass from "../models/SchoolClass.js";
import Section from "../models/Section.js";
import Subject from "../models/Subject.js";
import ClassSubject from "../models/ClassSubject.js";
import Enrollment from "../models/Enrollment.js";
import Attendance from "../models/Attendance.js";
import GradingScale from "../models/GradingScale.js";
import Examination from "../models/Examination.js";
import ExamSubject from "../models/ExamSubject.js";
import ExamMark from "../models/ExamMark.js";
import FeeStructure from "../models/FeeStructure.js";
import FeeInvoice from "../models/FeeInvoice.js";
import FeePayment from "../models/FeePayment.js";

const GENERATOR = "principal-dashboard-analytics-demo-v1";
const DAY = 86_400_000;
const now = new Date();
const dateAt = (days) => new Date(now.getTime() + days * DAY);
const registry = () => mongoose.connection.collection("principal_dashboard_demo_runs");
const trackedModels = {
  users: User, students: Student, enrollments: Enrollment, classSubjects: ClassSubject,
  attendance: Attendance, gradingScales: GradingScale, examinations: Examination,
  examSubjects: ExamSubject, examMarks: ExamMark, feeStructures: FeeStructure,
  feeInvoices: FeeInvoice, feePayments: FeePayment,
};

function parseArgs(args) {
  const options = { dryRun: false, clean: false, tenant: null };
  for (const arg of args) {
    if (arg === "--dry-run") options.dryRun = true;
    else if (arg === "--clean") options.clean = true;
    else if (arg.startsWith("--tenant=")) options.tenant = arg.slice(9).trim();
    else fail("Unknown argument: " + arg);
  }
  if (options.clean && options.dryRun) fail("--clean cannot be combined with --dry-run.");
  return options;
}

function isAutomatedTestFixture(tenant) {
  const slug = String(tenant.slug || "").toLowerCase();
  const name = String(tenant.name || "").toLowerCase();
  return slug.startsWith("api-test-") || slug.startsWith("cert-") ||
    name.startsWith("api test school ") || /^certificate [ab] /.test(name);
}

async function remember(runId, key, docs) {
  const records = Array.isArray(docs) ? docs : [docs];
  const ids = records.map((doc) => doc?._id).filter(Boolean);
  if (ids.length) await registry().updateOne({ _id: runId }, { $push: { [`created.${key}`]: { $each: ids } } });
  return records;
}

async function cleanRuns() {
  const runs = await registry().find({ generator: GENERATOR }).toArray();
  for (const run of runs) {
    const created = run.created || {};
    for (const [key, Model] of Object.entries(trackedModels)) {
      const ids = created[key] || [];
      if (ids.length) await Model.deleteMany({ tenantId: run.tenantId, _id: { $in: ids } });
    }
    await registry().deleteOne({ _id: run._id });
    console.log(`Cleaned analytics demo records for ${run.schoolName}.`);
  }
  if (!runs.length) console.log("No principal analytics demo records are registered for cleanup.");
}

async function populateTenant(tenant, runId) {
  const tenantId = tenant._id;
  const academicYear = await AcademicYear.findOne({ tenantId, status: "active" }).sort({ startDate: -1 }).lean();
  if (!academicYear) return { skipped: true, reason: "No active academic year." };
  let admin = await User.findOne({ tenantId, role: "school_admin", status: "active" }).sort({ createdAt: 1 });
  if (!admin) admin = await User.findOne({ tenantId, role: "principal", status: "active" }).sort({ createdAt: 1 });
  if (!admin) return { skipped: true, reason: "No active school administrator or principal account." };

  const classes = await SchoolClass.find({ tenantId, academicYearId: academicYear._id, status: "active" }).sort({ sortOrder: 1, name: 1 }).lean();
  if (!classes.length) return { skipped: true, reason: "No active classes in the selected academic year." };
  const classIds = classes.map((item) => item._id);
  const subjects = await Subject.find({ tenantId, status: "active" }).sort({ name: 1 }).lean();
  if (!subjects.length) return { skipped: true, reason: "No active subjects. Add subjects before seeding dashboard evidence." };

  const activeEnrollmentsBefore = await Enrollment.find({ tenantId, academicYearId: academicYear._id, status: "active" }).lean();
  if (!activeEnrollmentsBefore.length) return { skipped: true, reason: "No active enrollments. Run the existing test-school population seed first." };

  const classSubjects = [];
  for (const [classIndex, schoolClass] of classes.entries()) {
    const existing = await ClassSubject.find({ tenantId, academicYearId: academicYear._id, classId: schoolClass._id }).lean();
    const activeExisting = existing.filter((item) => item.status === "active");
    const existingSubjectIds = new Set(existing.map((item) => String(item.subjectId)));
    const missingSubjects = subjects.filter((subject) => !existingSubjectIds.has(String(subject._id))).slice(0, Math.max(0, 4 - activeExisting.length));
    const selected = activeExisting.length ? missingSubjects.map((subject, index) => ({
      tenantId, academicYearId: academicYear._id, classId: schoolClass._id, subjectId: subject._id,
      category: index < 3 ? "compulsory" : "elective", weeklyPeriods: index < 3 ? 5 : 2,
      sortOrder: activeExisting.length + index, status: "active", createdBy: admin._id, updatedBy: admin._id,
    })) : subjects.slice(0, Math.min(4, subjects.length)).filter((subject) => !existingSubjectIds.has(String(subject._id))).map((subject, index) => ({
      tenantId, academicYearId: academicYear._id, classId: schoolClass._id, subjectId: subject._id,
      category: index < 3 ? "compulsory" : "elective", weeklyPeriods: index < 3 ? 5 : 2,
      sortOrder: index, status: "active", createdBy: admin._id, updatedBy: admin._id,
    }));
    classSubjects.push(...activeExisting);
    if (selected.length) {
      const inserted = await ClassSubject.insertMany(selected);
      await remember(runId, "classSubjects", inserted);
      classSubjects.push(...inserted);
    }
  }

  let gradingScale = await GradingScale.findOne({ tenantId, status: "active" }).lean();
  if (!gradingScale) {
    const [created] = await remember(runId, "gradingScales", await GradingScale.create({
      tenantId, name: "Demo Analytics Grading Scale", description: "Synthetic dashboard test data",
      bands: [
        { grade: "A", minPercentage: 80, maxPercentage: 100, description: "Strong" },
        { grade: "B", minPercentage: 65, maxPercentage: 80, description: "Good" },
        { grade: "C", minPercentage: 50, maxPercentage: 65, description: "Developing" },
        { grade: "D", minPercentage: 0, maxPercentage: 50, description: "Needs support" },
      ],
      status: "active", createdBy: admin._id, updatedBy: admin._id,
    }));
    gradingScale = created.toObject();
  }

  const sections = await Section.find({ tenantId, classId: { $in: classIds }, status: "active" }).lean();

  const recentStudentDocs = [];
  const recentEnrollmentDocs = [];
  const firstClass = classes[0];
  const firstSection = sections.find((section) => String(section.classId) === String(firstClass._id)) || null;
  const shortId = String(tenantId).slice(-6).toUpperCase();
  for (let i = 0; i < 5; i += 1) {
    const admissionNumber = `DASHDEMO-${shortId}-${i + 1}`;
    let student = await Student.findOne({ tenantId, admissionNumber }).lean();
    if (!student) {
      student = await Student.create({
        tenantId, admissionNumber, firstName: ["Aarav", "Aisha", "Kabir", "Zoya", "Ishaan"][i],
        lastName: "Demo", dateOfBirth: dateAt(-365 * (8 + i)), gender: i % 2 ? "female" : "male",
        admissionDate: dateAt(-(i + 1)), guardianRelationship: "other",
        guardianName: "Demo Guardian", status: "active",
      });
      recentStudentDocs.push(student);
    }
    const existingEnrollment = await Enrollment.findOne({ tenantId, studentId: student._id, academicYearId: academicYear._id }).lean();
    if (!existingEnrollment) recentEnrollmentDocs.push({
      tenantId, studentId: student._id, academicYearId: academicYear._id,
      classId: firstClass._id, sectionId: firstSection?._id || null,
      enrollmentDate: dateAt(-(i + 1)), admissionType: "initial", status: "active",
    });
  }
  if (recentStudentDocs.length) await remember(runId, "students", recentStudentDocs);
  if (recentEnrollmentDocs.length) await remember(runId, "enrollments", await Enrollment.insertMany(recentEnrollmentDocs));

  const activeEnrollments = await Enrollment.find({ tenantId, academicYearId: academicYear._id, status: "active" }).lean();
  const enrollmentIds = activeEnrollments.map((item) => item._id);
  const enrollmentByClass = new Map();
  for (const enrollment of activeEnrollments) {
    const key = String(enrollment.classId);
    if (!enrollmentByClass.has(key)) enrollmentByClass.set(key, []);
    enrollmentByClass.get(key).push(enrollment);
  }

  // Fill only missing weekday attendance; never rewrite an existing attendance decision.
  const attendanceStart = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() - 29));
  const existingAttendance = await Attendance.find({
    tenantId, academicYearId: academicYear._id, enrollmentId: { $in: enrollmentIds },
    date: { $gte: attendanceStart, $lte: now },
  }).select("studentId date").lean();
  const attendanceKeys = new Set(existingAttendance.map((item) => `${item.studentId}:${new Date(item.date).toISOString().slice(0, 10)}`));
  const attendanceDocs = [];
  const weekdayDates = [];
  for (let offset = 29; offset >= 0; offset -= 1) {
    const date = dateAt(-offset);
    const weekday = date.getUTCDay();
    if (weekday !== 0 && weekday !== 6) weekdayDates.push(date);
  }
  const marker = await User.findOne({ tenantId, role: "teacher", status: "active" }).select("_id").lean() || { _id: admin._id };
  for (const [studentIndex, enrollment] of activeEnrollments.entries()) {
    const classDoc = classes.find((item) => String(item._id) === String(enrollment.classId));
    if (!classDoc) continue;
    for (const [dayIndex, date] of weekdayDates.entries()) {
      const key = `${enrollment.studentId}:${date.toISOString().slice(0, 10)}`;
      if (attendanceKeys.has(key)) continue;
      const isWatchlistStudent = studentIndex % 11 === 0;
      const absent = isWatchlistStudent ? dayIndex % 3 === 0 : dayIndex % 17 === 0;
      attendanceDocs.push({
        tenantId, studentId: enrollment.studentId, enrollmentId: enrollment._id,
        academicYearId: academicYear._id, classId: enrollment.classId, sectionId: enrollment.sectionId || null,
        date, status: absent ? "absent" : dayIndex % 13 === 0 ? "late" : "present",
        remarks: "Synthetic principal dashboard demo record", markedBy: marker._id,
      });
    }
  }
  if (attendanceDocs.length) await remember(runId, "attendance", await Attendance.insertMany(attendanceDocs, { ordered: false }));

  const currentYear = academicYear.name || String(now.getUTCFullYear());
  const examWindows = [
    { name: `Demo Analytics Baseline ${currentYear}`, offset: -75, scoreShift: 0 },
    { name: `Demo Analytics Recent ${currentYear}`, offset: -15, scoreShift: 5 },
  ];
  let examCount = 0;
  let markCount = 0;
  for (const schoolClass of classes) {
    const curriculum = classSubjects.filter((item) => String(item.classId) === String(schoolClass._id)).slice(0, 4);
    if (!curriculum.length) continue;
    for (const [examIndex, window] of examWindows.entries()) {
      const existingExam = await Examination.findOne({
        tenantId, academicYearId: academicYear._id, classId: schoolClass._id,
        sectionId: null, name: window.name,
      }).lean();
      if (existingExam) continue;
      const exam = await Examination.create({
        tenantId, academicYearId: academicYear._id, classId: schoolClass._id,
        sectionId: null, name: window.name, startDate: dateAt(window.offset),
        endDate: dateAt(window.offset + 2), status: "published",
        curriculumSnapshot: curriculum.map((item) => {
          const subject = subjects.find((entry) => String(entry._id) === String(item.subjectId));
          return { subjectId: item.subjectId, subjectName: subject?.name || "Subject", subjectCode: subject?.code || "", category: item.category, weeklyPeriods: item.weeklyPeriods, sortOrder: item.sortOrder };
        }),
        gradingScaleSnapshot: { gradingScaleId: gradingScale._id, name: gradingScale.name, bands: gradingScale.bands },
        createdBy: admin._id,
      });
      await remember(runId, "examinations", [exam]);
      const examSubjects = await ExamSubject.insertMany(curriculum.map((item, subjectIndex) => ({
        tenantId, examinationId: exam._id, subjectId: item.subjectId,
        examDate: dateAt(window.offset + subjectIndex), startTime: "09:00", endTime: "10:30",
        maxMarks: 100, passMarks: 35, durationMinutes: 90,
      })));
      await remember(runId, "examSubjects", examSubjects);
      const classEnrollments = (enrollmentByClass.get(String(schoolClass._id)) || []).slice(0, 40);
      const marks = [];
      for (const [studentIndex, enrollment] of classEnrollments.entries()) {
        for (const [subjectIndex, examSubject] of examSubjects.entries()) {
          const absent = studentIndex % 29 === 0;
          const baseline = 42 + ((studentIndex * 7 + subjectIndex * 11 + examIndex * 3) % 46);
          const marksObtained = absent ? null : Math.min(99, baseline + window.scoreShift);
          marks.push({
            tenantId, examinationId: exam._id, examSubjectId: examSubject._id,
            enrollmentId: enrollment._id, studentId: enrollment.studentId,
            absent, marksObtained, remarks: absent ? "Absent" : "Synthetic demo mark",
            enteredBy: admin._id,
          });
        }
      }
      if (marks.length) {
        await remember(runId, "examMarks", await ExamMark.insertMany(marks));
        markCount += marks.length;
      }
      examCount += 1;
    }
  }

  const dueDate = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), Math.min(28, now.getUTCDate() + 10)));
  const invoiceDocs = [];
  const paymentDocs = [];
  let invoiceIndex = 0;
  for (const schoolClass of classes) {
    let structure = await FeeStructure.findOne({
      tenantId, academicYearId: academicYear._id, classId: schoolClass._id,
      name: `Demo Analytics Fee Plan ${currentYear}`,
    }).lean();
    if (!structure) {
      structure = await FeeStructure.create({
        tenantId, academicYearId: academicYear._id, classId: schoolClass._id,
        name: `Demo Analytics Fee Plan ${currentYear}`,
        items: [
          { name: "Tuition", amount: 18000, frequency: "annually" },
          { name: "Activities", amount: 2500, frequency: "annually" },
        ], status: "active",
      });
      await remember(runId, "feeStructures", [structure]);
    }
    const classEnrollments = enrollmentByClass.get(String(schoolClass._id)) || [];
    for (const enrollment of classEnrollments) {
      const existingInvoice = await FeeInvoice.findOne({
        tenantId, enrollmentId: enrollment._id, feeStructureId: structure._id, dueDate,
      }).lean();
      if (existingInvoice) continue;
      const totalAmount = structure.items.reduce((sum, item) => sum + Number(item.amount || 0), 0);
      const paidAmount = invoiceIndex % 5 === 0 ? totalAmount : invoiceIndex % 5 <= 2 ? Math.round(totalAmount * 0.5) : 0;
      const invoice = await FeeInvoice.create({
        tenantId, enrollmentId: enrollment._id, studentId: enrollment.studentId,
        academicYearId: academicYear._id, feeStructureId: structure._id,
        invoiceNumber: `DASH-${shortId}-${String(invoiceIndex + 1).padStart(6, "0")}`,
        items: structure.items.map((item) => ({ name: item.name, amount: item.amount, frequency: item.frequency })),
        totalAmount, paidAmount, dueDate, status: paidAmount === totalAmount ? "paid" : paidAmount > 0 ? "partial" : "unpaid",
      });
      invoiceDocs.push(invoice);
      if (paidAmount > 0) paymentDocs.push({
        tenantId, invoiceId: invoice._id,
        receiptNumber: `DASH-RCT-${shortId}-${String(invoiceIndex + 1).padStart(6, "0")}`,
        amount: paidAmount, paymentDate: dateAt(-(invoiceIndex % Math.max(1, Math.min(10, now.getUTCDate() - 1)))),
        method: invoiceIndex % 2 ? "upi" : "cash", reference: `DASH-DEMO-${shortId}-${invoiceIndex + 1}`,
        notes: "Synthetic principal dashboard demo payment", receivedBy: admin._id, status: "posted",
      });
      invoiceIndex += 1;
    }
  }
  if (invoiceDocs.length) await remember(runId, "feeInvoices", invoiceDocs);
  if (paymentDocs.length) await remember(runId, "feePayments", await FeePayment.insertMany(paymentDocs));

  return {
    school: tenant.name, slug: tenant.slug, academicYear: academicYear.name,
    activeEnrollments: activeEnrollments.length, recentAdmissions: recentEnrollmentDocs.length,
    attendanceRecordsAdded: attendanceDocs.length, examinationsAdded: examCount,
    marksAdded: markCount, invoicesAdded: invoiceDocs.length, paymentsAdded: paymentDocs.length,
  };
}

async function main() {
  const options = parseArgs(process.argv.slice(2));
  const target = assertSafeSeedTarget({ nodeEnv: process.env.NODE_ENV, uri: env.mongoUri });
  await mongoose.connect(env.mongoUri);
  try {
    if (options.clean) {
      await cleanRuns();
      return;
    }
    const allTenants = await Tenant.find({}).sort({ name: 1 }).lean();
    const eligible = allTenants.filter((tenant) => !isAutomatedTestFixture(tenant));
    const tenants = options.tenant ? eligible.filter((tenant) => tenant.slug === options.tenant) : eligible;
    if (options.tenant && !tenants.length) fail(`No eligible tenant found with slug ${options.tenant}.`);
    if (options.dryRun) {
      const preview = [];
      for (const tenant of tenants) {
        const academicYear = await AcademicYear.findOne({ tenantId: tenant._id, status: "active" }).lean();
        const activeEnrollments = academicYear ? await Enrollment.countDocuments({ tenantId: tenant._id, academicYearId: academicYear._id, status: "active" }) : 0;
        const existingRun = await registry().findOne({ generator: GENERATOR, tenantId: tenant._id });
        preview.push({
          school: tenant.name, slug: tenant.slug, academicYear: academicYear?.name || null,
          activeEnrollments, priorRun: existingRun?.status || "not_started",
          eligible: Boolean(academicYear && activeEnrollments > 0),
        });
      }
      console.log(JSON.stringify({
        mode: "dry-run", target: { host: target.host, database: target.database, kind: target.kind },
        eligibleTenantCount: preview.filter((item) => item.eligible).length,
        tenants: preview,
        safeguards: ["NODE_ENV=test", "MONGO_TEST_URI only", "database name must contain test", "localhost or MongoDB Atlas host", "automated API/certificate fixtures excluded", "existing attendance, marks, invoices and payments are never overwritten", "cleanup deletes only IDs recorded by this seeder"],
      }, null, 2));
      return;
    }

    const results = [];
    for (const tenant of tenants) {
      const prior = await registry().findOne({ generator: GENERATOR, tenantId: tenant._id });
      if (prior?.status === "complete") {
        results.push({ school: tenant.name, skipped: true, reason: "Already seeded; run --clean before regenerating." });
        continue;
      }
      if (prior) fail(`An incomplete run exists for ${tenant.slug}. Run --clean before retrying.`);
      const { insertedId } = await registry().insertOne({
        generator: GENERATOR, tenantId: tenant._id, schoolName: tenant.name,
        status: "in_progress", createdAt: new Date(), created: {},
      });
      try {
        const summary = await populateTenant(tenant, insertedId);
        await registry().updateOne({ _id: insertedId }, { $set: { status: summary.skipped ? "skipped" : "complete", summary, completedAt: new Date() } });
        results.push(summary);
      } catch (error) {
        await registry().updateOne({ _id: insertedId }, { $set: { status: "failed", error: String(error.message), failedAt: new Date() } });
        throw new Error(`Analytics demo seed failed for ${tenant.slug}: ${error.message}`);
      }
    }
    console.log(JSON.stringify({ target: { host: target.host, database: target.database, kind: target.kind }, results }, null, 2));
  } finally {
    await mongoose.disconnect();
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((error) => {
    console.error("Principal analytics demo seed failed:", error.message);
    process.exitCode = 1;
  });
}
