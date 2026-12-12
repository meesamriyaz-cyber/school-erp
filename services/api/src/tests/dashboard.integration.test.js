import dotenv from "dotenv";
dotenv.config({ path: new URL("../../.env", import.meta.url), override: false });
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import mongoose from "mongoose";
import { randomUUID } from "node:crypto";
import app from "../app.js";
import env from "../config/env.js";
import Tenant from "../models/Tenant.js";
import User from "../models/User.js";
import Student from "../models/Student.js";
import AcademicYear from "../models/AcademicYear.js";
import SchoolClass from "../models/SchoolClass.js";
import Enrollment from "../models/Enrollment.js";
import Attendance from "../models/Attendance.js";
import Examination from "../models/Examination.js";
import ExamSubject from "../models/ExamSubject.js";
import Subject from "../models/Subject.js";
import ExamMark from "../models/ExamMark.js";
import FeeInvoice from "../models/FeeInvoice.js";
import FeePayment from "../models/FeePayment.js";
import Staff from "../models/Staff.js";
import { createAccessToken } from "../utils/tokens.js";

const TEST_DB = "school-erp-test";
let server, baseUrl, school, otherSchool, admin, otherAdmin, year, student, enrollment;
const tenantIds = [], userIds = [];
const request = async (path, token) => {
  const response = await fetch(baseUrl + path, { headers: token ? { Authorization: `Bearer ${token}` } : {} });
  return { status: response.status, body: await response.json() };
};
const createSchool = async (label) => {
  const suffix = randomUUID().replaceAll("-", "").slice(0, 10);
  const tenant = await Tenant.create({ name: `Dashboard ${label} ${suffix}`, slug: `dashboard-${label}-${suffix}`, status: "active" });
  tenantIds.push(tenant._id);
  return tenant;
};
const createAdmin = async (tenant) => {
  const user = await User.create({ tenantId: tenant._id, firstName: "Dashboard", lastName: "Admin", email: `dashboard-${randomUUID()}@example.test`, passwordHash: "test-only", role: "school_admin", status: "active", authVersion: 0 });
  userIds.push(user._id);
  return { user, token: createAccessToken(user) };
};

describe("Institutional dashboard analytics API", () => {
  beforeAll(async () => {
    if (env.nodeEnv !== "test") throw new Error("Safety stop: NODE_ENV=test is required");
    const match = typeof env.mongoUri === "string" ? env.mongoUri.match(/^mongodb(?:\+srv)?:\/\/[^/]+\/([^?]+)(?:\?.*)?$/) : null;
    if (!match || decodeURIComponent(match[1]) !== TEST_DB) throw new Error(`Safety stop: expected ${TEST_DB}`);
    await mongoose.connect(env.mongoUri, { serverSelectionTimeoutMS: 10000 });
    if (mongoose.connection.name !== TEST_DB) throw new Error("Safety stop: unexpected test database");
    await Promise.all([Tenant.init(), User.init(), Student.init(), AcademicYear.init(), SchoolClass.init(), Enrollment.init(), Attendance.init(), Staff.init(), Examination.init(), ExamSubject.init(), Subject.init(), ExamMark.init(), FeeInvoice.init(), FeePayment.init()]);
    school = await createSchool("A");
    otherSchool = await createSchool("B");
    admin = await createAdmin(school);
    otherAdmin = await createAdmin(otherSchool);
    year = await AcademicYear.create({ tenantId: school._id, name: `AY-${randomUUID().slice(0, 7)}`, startDate: "2026-04-01", endDate: "2027-03-31", status: "active" });
    student = await Student.create({ tenantId: school._id, admissionNumber: `DASH-${randomUUID().slice(0, 7)}`, firstName: "Amina", admissionDate: "2026-04-01" });
    enrollment = await Enrollment.create({ tenantId: school._id, studentId: student._id, academicYearId: year._id, classId: (await SchoolClass.create({ tenantId: school._id, academicYearId: year._id, name: "Class 5" }))._id, enrollmentDate: "2026-04-01", status: "active" });
    await Staff.create({ tenantId: school._id, firstName: "Teacher", lastName: "One", employeeType: "teaching", designation: "Teacher", employmentType: "full_time", joiningDate: "2026-04-01", employmentStatus: "active" });
    const today = new Date();
    const date = new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate()));
    await Attendance.create({ tenantId: school._id, studentId: student._id, enrollmentId: enrollment._id, academicYearId: year._id, classId: enrollment.classId, date, status: "present", markedBy: admin.user._id });
    server = app.listen(0, "127.0.0.1");
    await new Promise((resolve, reject) => { server.once("listening", resolve); server.once("error", reject); });
    baseUrl = `http://127.0.0.1:${server.address().port}/api/v1`;
  }, 30000);

  afterAll(async () => {
    if (server) await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
    if (mongoose.connection.readyState === 1) {
      await Attendance.deleteMany({ tenantId: { $in: tenantIds } });
      await FeePayment.deleteMany({ tenantId: { $in: tenantIds } });
      await FeeInvoice.deleteMany({ tenantId: { $in: tenantIds } });
      await ExamMark.deleteMany({ tenantId: { $in: tenantIds } });
      await ExamSubject.deleteMany({ tenantId: { $in: tenantIds } });
      await Subject.deleteMany({ tenantId: { $in: tenantIds } });
      await Examination.deleteMany({ tenantId: { $in: tenantIds } });
      await Staff.deleteMany({ tenantId: { $in: tenantIds } });
      await Enrollment.deleteMany({ tenantId: { $in: tenantIds } });
      await Student.deleteMany({ tenantId: { $in: tenantIds } });
      await SchoolClass.deleteMany({ tenantId: { $in: tenantIds } });
      await AcademicYear.deleteMany({ tenantId: { $in: tenantIds } });
      await User.deleteMany({ _id: { $in: userIds } });
      await Tenant.deleteMany({ _id: { $in: tenantIds } });
      await mongoose.disconnect();
    }
  }, 30000);

  it("returns tenant-scoped live indicators for the selected academic year", async () => {
    const response = await request(`/reports/dashboard?academicYearId=${year._id}`, admin.token);
    expect(response.status).toBe(200);
    expect(response.body.data).toMatchObject({
      academicYear: { id: String(year._id), name: year.name },
      students: { total: 1, active: 1 },
      enrollments: { active: 1, total: 1 },
      staff: { totalActive: 1, teaching: 1, nonTeaching: 0 },
      attendance: { today: { present: 1, attended: 1, marked: 1, percentage: 100 } },
    });
    expect(response.body.data.attendance.trend).toHaveLength(1);
    expect(response.body.data.analytics).toMatchObject({
      performanceTrend: [],
      feeTrend: [],
      enrollmentTrend: [],
      attendanceRisk: {
        windowDays: 30,
        minimumRecordedDays: 5,
        thresholdPercentage: 75,
        studentsAssessed: 0,
        studentsBelowThreshold: 0,
        cohortRiskPercentage: null,
      },
    });
    expect(response.body.data.analytics.riskMethodology).toContain("not an individual prediction");
    expect(response.body.data.analytics.dataCoverage).toMatchObject({
      academic: { status: "no_records", publishedExaminations: 0, marksRecorded: 0 },
      attendance: { status: "insufficient_data", activeEnrollments: 1, attendanceRecordsLast30Days: 1, studentsMeetingFiveDayMinimum: 0 },
      finance: { status: "no_records", invoices: 0 },
      enrollment: { status: "insufficient_data", activeEnrollments: 1, newEnrollmentsLastSixMonths: 0 },
    });
    expect(response.body.data.analytics.forecasts).toMatchObject({
      feeCollection: { status: "insufficient_data", requiredElapsedDays: 7, requiredTransactions: 3 },
      enrollment: { status: "insufficient_data", requiredElapsedDays: 7, requiredEnrollments: 3 },
      academicOutcomes: { status: "insufficient_data", minimumComparableExaminations: 3 },
      individualAttendanceRisk: { status: "not_projected" },
    });
  });

  it("does not disclose another school's dashboard and rejects invalid year filters", async () => {
    const hidden = await request(`/reports/dashboard?academicYearId=${year._id}`, otherAdmin.token);
    expect(hidden.status).toBe(404);
    expect((await request("/reports/dashboard?academicYearId=invalid", admin.token)).status).toBe(400);
  });

  it("allows principals to access only their own school's leadership dashboard", async () => {
    const principal = await User.create({
      tenantId: school._id,
      firstName: "Principal",
      lastName: "Leader",
      email: `principal-${randomUUID()}@example.test`,
      passwordHash: "test-only",
      role: "principal",
      status: "active",
      authVersion: 0,
    });
    userIds.push(principal._id);
    const response = await request(`/reports/dashboard?academicYearId=${year._id}`, createAccessToken(principal));
    expect(response.status).toBe(200);
    expect(response.body.data.analytics).toHaveProperty("leadershipInsights");
    expect(response.body.data.analytics).toHaveProperty("forecasts");
    expect(response.body.data.analytics.dataCoverage).toMatchObject({
      academic: { minimumExaminationsForTrend: 2 },
      attendance: { minimumRecordedDaysPerStudent: 5, readinessCoveragePercentage: 70 },
      finance: { minimumPaymentsForRunRate: 3, minimumElapsedDaysForRunRate: 7 },
      enrollment: { minimumForRunRate: 3, minimumElapsedDaysForRunRate: 7 },
    });
    const otherSchoolResponse = await request(`/reports/dashboard?academicYearId=${year._id}`, otherAdmin.token);
    expect(otherSchoolResponse.status).toBe(404);
  });

  it("requires authentication and excludes users without school-admin permissions", async () => {
    expect((await request("/reports/dashboard")).status).toBe(401);
    const teacher = await User.create({ tenantId: school._id, firstName: "Teacher", lastName: "User", email: `teacher-${randomUUID()}@example.test`, passwordHash: "test-only", role: "teacher", status: "active", authVersion: 0 });
    userIds.push(teacher._id);
    expect((await request("/reports/dashboard", createAccessToken(teacher))).status).toBe(403);
  });

  it("enforces principal, school-admin, and platform route boundaries for sensitive actions", async () => {
    const principal = await User.create({
      tenantId: school._id, firstName: "Principal", lastName: "Reviewer",
      email: `principal-boundary-${randomUUID()}@example.test`,
      passwordHash: "test-only", role: "principal", status: "active", authVersion: 0,
    });
    const platformAdmin = await User.create({
      tenantId: null, firstName: "Platform", lastName: "Operator",
      email: `platform-boundary-${randomUUID()}@example.test`,
      passwordHash: "test-only", role: "platform_admin", status: "active", authVersion: 0,
    });
    userIds.push(principal._id, platformAdmin._id);

    const principalToken = createAccessToken(principal);
    const platformToken = createAccessToken(platformAdmin);
    const examinationId = new mongoose.Types.ObjectId().toString();

    const principalWrite = await fetch(baseUrl + "/fees/invoices", {
      method: "POST",
      headers: { Authorization: `Bearer ${principalToken}`, "Content-Type": "application/json" },
      body: JSON.stringify({}),
    });
    expect(principalWrite.status).toBe(403);

    const adminApproval = await fetch(baseUrl + `/examinations/${examinationId}/publish/approve`, {
      method: "POST",
      headers: { Authorization: `Bearer ${admin.token}`, "Content-Type": "application/json" },
      body: JSON.stringify({}),
    });
    expect(adminApproval.status).toBe(403);

    const platformSchoolAccess = await request("/reports/dashboard", platformToken);
    expect(platformSchoolAccess.status).toBe(403);
  });
  it("keeps published examination cohorts intact after an enrollment is withdrawn", async () => {
    const withdrawnStudent = await Student.create({
      tenantId: school._id,
      admissionNumber: `DASH-HIST-${randomUUID().slice(0, 7)}`,
      firstName: "Historical",
      admissionDate: "2026-04-01",
    });
    const withdrawnEnrollment = await Enrollment.create({
      tenantId: school._id,
      studentId: withdrawnStudent._id,
      academicYearId: year._id,
      classId: enrollment.classId,
      enrollmentDate: "2026-04-01",
      status: "withdrawn",
      endedAt: new Date(),
    });
    const examination = await Examination.create({
      tenantId: school._id,
      academicYearId: year._id,
      classId: enrollment.classId,
      name: `Published history ${randomUUID().slice(0, 6)}`,
      startDate: new Date("2026-11-01"),
      endDate: new Date("2026-11-10"),
      status: "published",
      createdBy: admin.user._id,
    });
    const subject = await Subject.create({
      tenantId: school._id,
      name: `Mathematics ${randomUUID().slice(0, 6)}`,
    });
    const examSubject = await ExamSubject.create({
      tenantId: school._id,
      examinationId: examination._id,
      subjectId: subject._id,
      examDate: new Date("2026-11-05"),
      maxMarks: 100,
      passMarks: 40,
    });
    await ExamMark.create([
      { tenantId: school._id, examinationId: examination._id, examSubjectId: examSubject._id, enrollmentId: enrollment._id, studentId: student._id, marksObtained: 80, absent: false, enteredBy: admin.user._id },
      { tenantId: school._id, examinationId: examination._id, examSubjectId: examSubject._id, enrollmentId: withdrawnEnrollment._id, studentId: withdrawnStudent._id, marksObtained: 60, absent: false, enteredBy: admin.user._id },
    ]);

    const response = await request(`/reports/dashboard?academicYearId=${year._id}`, admin.token);
    expect(response.status).toBe(200);
    expect(response.body.data.examinations.latestResult).toMatchObject({
      examinationId: String(examination._id),
      students: 2,
      averagePercentage: 70,
      passRate: 100,
    });
    expect(response.body.data.analytics.performanceTrend).toEqual([
      expect.objectContaining({ examinationId: String(examination._id), students: 2, averagePercentage: 70, passRate: 100 }),
    ]);
    expect(response.body.data.analytics.classPerformance).toEqual([
      expect.objectContaining({ examinationId: String(examination._id), className: "Class 5", averagePercentage: 70, passRate: 100, studentsAssessed: 2 }),
    ]);
    expect(response.body.data.analytics.subjectPerformance).toEqual([
      expect.objectContaining({ averagePercentage: 70, passRate: 100, studentsAssessed: 2 }),
    ]);
    expect(response.body.data.analytics.dataCoverage.academic).toMatchObject({
      status: "available",
      publishedExaminations: 1,
      examinationsWithMarks: 1,
      examSubjects: 1,
      marksRecorded: 2,
    });
  });

  it("compares the latest published examination per class and flags active students for academic support", async () => {
    const secondClass = await SchoolClass.create({
      tenantId: school._id, academicYearId: year._id, name: "Class 6",
    });
    const secondStudent = await Student.create({
      tenantId: school._id, admissionNumber: `DASH-ACADEMIC-${randomUUID().slice(0, 7)}`,
      firstName: "Bilal", admissionDate: "2026-04-01",
    });
    const secondEnrollment = await Enrollment.create({
      tenantId: school._id, studentId: secondStudent._id, academicYearId: year._id,
      classId: secondClass._id, enrollmentDate: "2026-04-01", status: "active",
    });
    const mathematics = await Subject.create({ tenantId: school._id, name: `Mathematics ${randomUUID().slice(0, 6)}` });
    const science = await Subject.create({ tenantId: school._id, name: `Science ${randomUUID().slice(0, 6)}` });
    const examDate = new Date();
    const firstExam = await Examination.create({
      tenantId: school._id, academicYearId: year._id, classId: enrollment.classId,
      name: `Class 5 latest ${randomUUID().slice(0, 6)}`,
      startDate: examDate, endDate: examDate, status: "published", createdBy: admin.user._id,
    });
    const secondExam = await Examination.create({
      tenantId: school._id, academicYearId: year._id, classId: secondClass._id,
      name: `Class 6 latest ${randomUUID().slice(0, 6)}`,
      startDate: examDate, endDate: examDate, status: "published", createdBy: admin.user._id,
    });
    const examSubjects = await ExamSubject.create([
      { tenantId: school._id, examinationId: firstExam._id, subjectId: mathematics._id, examDate, maxMarks: 100, passMarks: 40 },
      { tenantId: school._id, examinationId: firstExam._id, subjectId: science._id, examDate, maxMarks: 100, passMarks: 40 },
      { tenantId: school._id, examinationId: secondExam._id, subjectId: mathematics._id, examDate, maxMarks: 100, passMarks: 40 },
      { tenantId: school._id, examinationId: secondExam._id, subjectId: science._id, examDate, maxMarks: 100, passMarks: 40 },
    ]);
    await ExamMark.create([
      { tenantId: school._id, examinationId: firstExam._id, examSubjectId: examSubjects[0]._id, enrollmentId: enrollment._id, studentId: student._id, marksObtained: 20, absent: false, enteredBy: admin.user._id },
      { tenantId: school._id, examinationId: firstExam._id, examSubjectId: examSubjects[1]._id, enrollmentId: enrollment._id, studentId: student._id, marksObtained: 30, absent: false, enteredBy: admin.user._id },
      { tenantId: school._id, examinationId: secondExam._id, examSubjectId: examSubjects[2]._id, enrollmentId: secondEnrollment._id, studentId: secondStudent._id, marksObtained: 80, absent: false, enteredBy: admin.user._id },
      { tenantId: school._id, examinationId: secondExam._id, examSubjectId: examSubjects[3]._id, enrollmentId: secondEnrollment._id, studentId: secondStudent._id, marksObtained: 75, absent: false, enteredBy: admin.user._id },
    ]);

    const response = await request(`/reports/dashboard?academicYearId=${year._id}`, admin.token);
    expect(response.status).toBe(200);
    expect(response.body.data.analytics.classPerformance).toHaveLength(2);
    expect(response.body.data.analytics.subjectPerformance).toEqual(expect.arrayContaining([
      expect.objectContaining({ subjectId: String(mathematics._id), classesRepresented: 2, studentsAssessed: 2 }),
      expect.objectContaining({ subjectId: String(science._id), classesRepresented: 2, studentsAssessed: 2 }),
    ]));
    expect(response.body.data.analytics.academicSupport).toMatchObject({
      studentsFlagged: 1,
      students: [expect.objectContaining({
        studentId: String(student._id), name: "Amina", className: "Class 5",
        averagePercentage: 25, assessedSubjects: 2, failedSubjects: 2,
        reviewReason: "Multiple subject failures",
      })],
    });
    expect(response.body.data.analytics.leadershipInsights).toEqual(expect.arrayContaining([
      expect.objectContaining({ id: "academic-support", destination: "Examinations" }),
    ]));
  });

  it("projects next-assessment class outcomes only from three comparable published examinations", async () => {
    const projectionClass = await SchoolClass.create({ tenantId: school._id, academicYearId: year._id, name: "Projection Class" });
    const projectionStudent = await Student.create({ tenantId: school._id, admissionNumber: `DASH-PROJ-${randomUUID().slice(0, 7)}`, firstName: "Projection", admissionDate: "2026-04-01" });
    const projectionEnrollment = await Enrollment.create({ tenantId: school._id, studentId: projectionStudent._id, academicYearId: year._id, classId: projectionClass._id, enrollmentDate: "2026-04-01", status: "active" });
    const examDates = ["2026-09-01", "2026-10-01", "2026-11-01"];
    const examinations = await Promise.all(examDates.map((date, index) => Examination.create({
      tenantId: school._id, academicYearId: year._id, classId: projectionClass._id,
      name: `Comparable assessment ${index + 1} ${randomUUID().slice(0, 5)}`,
      startDate: new Date(date), endDate: new Date(date), status: "published", createdBy: admin.user._id,
    })));
    for (let index = 0; index < examinations.length; index += 1) {
      const subject = await Subject.create({ tenantId: school._id, name: `Projection subject ${randomUUID().slice(0, 5)}` });
      const examSubject = await ExamSubject.create({
        tenantId: school._id, examinationId: examinations[index]._id, subjectId: subject._id,
        examDate: new Date(examDates[index]), maxMarks: 100, passMarks: 40,
      });
      await ExamMark.create({
        tenantId: school._id, examinationId: examinations[index]._id, examSubjectId: examSubject._id,
        enrollmentId: projectionEnrollment._id, studentId: projectionStudent._id, marksObtained: 50 + (index * 10),
        absent: false, enteredBy: admin.user._id,
      });
    }
    const response = await request(`/reports/dashboard?academicYearId=${year._id}`, admin.token);
    expect(response.status).toBe(200);
    const forecast = response.body.data.analytics.forecasts.academicOutcomes;
    expect(forecast.status).toBe("available");
    expect(forecast.minimumComparableExaminations).toBe(3);
    expect(forecast.classesProjected).toEqual(expect.arrayContaining([
      expect.objectContaining({
        classId: String(projectionClass._id), observedExaminations: 3,
        latestAveragePercentage: 70, projectedNextAveragePercentage: 80,
        confidence: "low",
      }),
    ]));
    expect(forecast.caveat).toContain("not a student-level prediction");
  });

  it("limits attendance early warning to active enrollments in the selected year", async () => {
    const now = new Date();
    const dayStart = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
    const activeStatuses = ["present", "absent", "present", "absent"];
    await Attendance.create(activeStatuses.map((status, index) => ({
      tenantId: school._id,
      studentId: student._id,
      enrollmentId: enrollment._id,
      academicYearId: year._id,
      classId: enrollment.classId,
      date: new Date(dayStart.getTime() - (index + 1) * 86400000),
      status,
      markedBy: admin.user._id,
    })));

    const formerStudent = await Student.create({
      tenantId: school._id,
      admissionNumber: `DASH-FORMER-${randomUUID().slice(0, 7)}`,
      firstName: "Former",
      admissionDate: "2026-04-01",
    });
    const formerEnrollment = await Enrollment.create({
      tenantId: school._id,
      studentId: formerStudent._id,
      academicYearId: year._id,
      classId: enrollment.classId,
      enrollmentDate: "2026-04-01",
      status: "transferred",
      endedAt: new Date(),
    });
    await Attendance.create(Array.from({ length: 5 }, (_, index) => ({
      tenantId: school._id,
      studentId: formerStudent._id,
      enrollmentId: formerEnrollment._id,
      academicYearId: year._id,
      classId: enrollment.classId,
      date: new Date(dayStart.getTime() - index * 86400000),
      status: "absent",
      markedBy: admin.user._id,
    })));

    const response = await request(`/reports/dashboard?academicYearId=${year._id}`, admin.token);
    expect(response.status).toBe(200);
    expect(response.body.data.analytics.attendanceRisk).toMatchObject({
      studentsAssessed: 1,
      studentsBelowThreshold: 1,
      cohortRiskPercentage: 100,
    });
    expect(response.body.data.analytics.attendanceRisk.students).toEqual([
      expect.objectContaining({ studentId: String(student._id), name: "Amina", className: "Class 5", attendanceRate: 60, recordedDays: 5 }),
    ]);
    expect(response.body.data.analytics.dataCoverage.attendance).toMatchObject({
      status: "available",
      activeEnrollments: 3,
      attendanceRecordsLast30Days: 5,
      studentsWithAttendance: 1,
      studentsMeetingFiveDayMinimum: 1,
      coveragePercentage: 33.3,
    });
    expect(response.body.data.analytics.leadershipInsights).toEqual(
      expect.arrayContaining([expect.objectContaining({ id: "attendance-support", priority: "high", destination: "Attendance Reports" })]),
    );
  });

  it("attributes payment reversals to the month they were reversed and reconciles invoice balances", async () => {
    const now = new Date();
    const currentMonth = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 2, 12));
    const priorMonth = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 1, 15, 12));
    const invoice = await FeeInvoice.create({
      tenantId: school._id,
      enrollmentId: enrollment._id,
      studentId: student._id,
      academicYearId: year._id,
      feeStructureId: new mongoose.Types.ObjectId(),
      invoiceNumber: `DASH-INV-${randomUUID().slice(0, 8)}`,
      items: [{ name: "Tuition", amount: 2000, frequency: "annually" }],
      totalAmount: 2000,
      paidAmount: 1000,
      dueDate: new Date("2027-03-31"),
      status: "partial",
    });
    await FeePayment.create([
      { tenantId: school._id, invoiceId: invoice._id, receiptNumber: `DASH-R1-${randomUUID().slice(0, 6)}`, amount: 1000, paymentDate: priorMonth, method: "cash", receivedBy: admin.user._id, status: "posted" },
      { tenantId: school._id, invoiceId: invoice._id, receiptNumber: `DASH-R2-${randomUUID().slice(0, 6)}`, amount: 500, paymentDate: priorMonth, method: "cash", receivedBy: admin.user._id, status: "reversed", reversedAt: currentMonth, reversedBy: admin.user._id },
      { tenantId: school._id, invoiceId: invoice._id, receiptNumber: `DASH-R3-${randomUUID().slice(0, 6)}`, amount: 500, paymentDate: currentMonth, method: "upi", receivedBy: admin.user._id, status: "posted" },
    ]);

    const response = await request(`/reports/dashboard?academicYearId=${year._id}`, admin.token);
    expect(response.status).toBe(200);
    expect(response.body.data.fees).toMatchObject({ posted: 1500, reversed: 500, net: 1000, outstanding: 1000 });
    expect(response.body.data.fees.reconciliation).toMatchObject({ status: "matched", paymentNet: 1000, invoicePaidAmount: 1000, difference: 0, invoiceCount: 1 });
    expect(response.body.data.analytics.dataCoverage.finance).toMatchObject({
      status: "ready",
      invoices: 1,
      paymentsLastSixMonths: 3,
      reconciliation: "matched",
    });
    const trend = response.body.data.analytics.feeTrend;
    const previous = trend.find((item) => item.month === priorMonth.toISOString().slice(0, 7));
    const current = trend.find((item) => item.month === currentMonth.toISOString().slice(0, 7));
    expect(previous).toMatchObject({ collected: 1000, reversed: 0, net: 1000 });
    expect(current).toMatchObject({ collected: 500, reversed: 500, net: 0 });
  });

  it("flags fee ledger discrepancies instead of silently treating them as reconciled", async () => {
    const invoice = await FeeInvoice.create({
      tenantId: school._id,
      enrollmentId: enrollment._id,
      studentId: student._id,
      academicYearId: year._id,
      feeStructureId: new mongoose.Types.ObjectId(),
      invoiceNumber: `DASH-MISMATCH-${randomUUID().slice(0, 8)}`,
      items: [{ name: "Transport", amount: 1000, frequency: "annually" }],
      totalAmount: 1000,
      paidAmount: 0,
      dueDate: new Date("2027-03-31"),
      status: "unpaid",
    });
    await FeePayment.create({
      tenantId: school._id,
      invoiceId: invoice._id,
      receiptNumber: `DASH-MISMATCH-R-${randomUUID().slice(0, 6)}`,
      amount: 100,
      paymentDate: new Date(),
      method: "cash",
      receivedBy: admin.user._id,
      status: "posted",
    });

    const response = await request(`/reports/dashboard?academicYearId=${year._id}`, admin.token);
    expect(response.status).toBe(200);
    expect(response.body.data.fees.reconciliation).toMatchObject({
      status: "attention_required",
      paymentNet: 1100,
      invoicePaidAmount: 1000,
      difference: 100,
      invoiceCount: 2,
    });
    expect(response.body.data.fees.collectionRate).toBe(33.3);
    expect(response.body.data.analytics.leadershipInsights).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ id: "fee-reconciliation", priority: "high", destination: "Fees & Payments" }),
        expect.objectContaining({ id: "fee-collection-progress", destination: "Fees & Payments" }),
      ]),
    );
  });

});
