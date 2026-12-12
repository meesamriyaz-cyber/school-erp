import mongoose from "mongoose";
import Student from "../models/Student.js";
import Enrollment from "../models/Enrollment.js";
import AcademicYear from "../models/AcademicYear.js";
import TeacherAssignment from "../models/TeacherAssignment.js";
import Examination from "../models/Examination.js";
import ExamMark from "../models/ExamMark.js";
import ExamSubject from "../models/ExamSubject.js";
import SchoolClass from "../models/SchoolClass.js";
import { loadResultContext } from "./examResultController.js";
import FeeInvoice from "../models/FeeInvoice.js";
import FeePayment from "../models/FeePayment.js";
import Attendance from "../models/Attendance.js";
import Staff from "../models/Staff.js";
import { teacherCanAccessEnrollment } from "../utils/teacherAssignmentScope.js";

const validId = mongoose.isValidObjectId;
const fail = (res, status, message) => res.status(status).json({ success: false, message });
const parseDate = (value) => {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
  const date = new Date(`${value}T00:00:00.000Z`);
  return Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== value ? null : date;
};
export const getStudentAcademicHistory = async (req, res, next) => {
  try {
    const { studentId } = req.query;
    if (!validId(studentId)) return fail(res, 400, "A valid student ID is required");
    const student = await Student.findOne({ _id: studentId, tenantId: req.tenantId })
      .select("admissionNumber firstName lastName status").lean();
    if (!student) return fail(res, 404, "Student not found");
    const enrollments = await Enrollment.find({ tenantId: req.tenantId, studentId })
      .populate("academicYearId", "name startDate endDate")
      .populate("classId", "name").populate("sectionId", "name")
      .sort({ enrollmentDate: 1, _id: 1 }).lean();
    if (req.auth.role === "teacher") {
      const allowed = [];
      for (const enrollment of enrollments) if (await teacherCanAccessEnrollment(req, enrollment)) allowed.push(enrollment);
      if (!allowed.length) return fail(res, 404, "Student not found");
      if (allowed.length !== enrollments.length) return fail(res, 403, "You can only view academic history within your teaching assignments");
    }
    const exams = await Examination.find({ tenantId: req.tenantId, status: "published", academicYearId: { $in: enrollments.map((item) => item.academicYearId?._id).filter(Boolean) } })
      .sort({ startDate: 1 }).lean();
    const academicResults = [];
    for (const exam of exams) {
      const matchingEnrollments = enrollments.filter((item) =>
        String(item.academicYearId?._id) === String(exam.academicYearId) &&
        String(item.classId?._id) === String(exam.classId) &&
        (!exam.sectionId || String(item.sectionId?._id || "") === String(exam.sectionId))
      );
      if (!matchingEnrollments.length) continue;
      const context = await loadResultContext(req.tenantId, exam, { includeHistoricalEnrollments: true });
      for (const enrollment of matchingEnrollments) {
        const result = context.results.find((item) => String(item.enrollmentId) === String(enrollment._id));
        if (result) academicResults.push({
          examinationId: exam._id, examinationName: exam.name, academicYearId: exam.academicYearId,
          enrollmentId: enrollment._id, startDate: exam.startDate, result,
        });
      }
    }
    const enrollmentHistory = enrollments.map((item) => ({
      _id: item._id, academicYearId: item.academicYearId, classId: item.classId, sectionId: item.sectionId,
      enrollmentDate: item.enrollmentDate, admissionType: item.admissionType, status: item.status, endedAt: item.endedAt,
    }));
    return res.json({ success: true, data: { student, enrollments: enrollmentHistory, academicResults } });
  } catch (error) { return next(error); }
};

export const getEnrollmentStrengthReport = async (req, res, next) => {
  try {
    const { academicYearId, classId } = req.query;
    if (academicYearId && !validId(academicYearId)) return fail(res, 400, "Invalid academic year ID");
    if (classId && !validId(classId)) return fail(res, 400, "Invalid class ID");
    if (academicYearId && !await AcademicYear.exists({ _id: academicYearId, tenantId: req.tenantId })) return fail(res, 404, "Academic year not found");
    const filter = { tenantId: req.tenantId, ...(academicYearId ? { academicYearId } : {}), ...(classId ? { classId } : {}) };
    if (req.auth.role === "teacher") {
      const assignments = await TeacherAssignment.find({ ...filter, teacherId: req.auth.userId, status: "active" }).select("academicYearId classId sectionId").lean();
      if (!assignments.length) return res.json({ success: true, data: [], summary: { totalStudents: 0, classes: 0 } });
      filter.$or = assignments.map((item) => ({ academicYearId: item.academicYearId, classId: item.classId, ...(item.sectionId ? { sectionId: item.sectionId } : {}) }));
    }
    const enrollments = await Enrollment.find(filter).populate("academicYearId", "name")
      .populate("classId", "name").populate("sectionId", "name")
      .populate("studentId", "status").lean();
    const grouped = new Map();
    for (const item of enrollments) {
      const key = [item.academicYearId?._id, item.classId?._id, item.sectionId?._id || "none"].join(":");
      if (!grouped.has(key)) grouped.set(key, {
        academicYear: item.academicYearId?.name || "", className: item.classId?.name || "",
        sectionName: item.sectionId?.name || "—", active: 0, completed: 0, transferred: 0, withdrawn: 0,
      });
      if (item.studentId?.status === "active") grouped.get(key)[item.status] += 1;
    }
    const data = [...grouped.values()];
    return res.json({ success: true, data, summary: { totalStudents: data.reduce((sum, item) => sum + item.active + item.completed + item.transferred + item.withdrawn, 0), classes: data.length } });
  } catch (error) { return next(error); }
};

export const getFeeCollectionReport = async (req, res, next) => {
  try {
    const { academicYearId, classId, sectionId, from, to } = req.query;
    if (academicYearId && !validId(academicYearId)) return fail(res, 400, "Invalid academic year ID");
    if (classId && !validId(classId)) return fail(res, 400, "Invalid class ID");
    if (sectionId && !validId(sectionId)) return fail(res, 400, "Invalid section ID");
    const start = from ? parseDate(from) : null, end = to ? parseDate(to) : null;
    if ((from && !start) || (to && !end) || (start && end && start > end)) return fail(res, 400, "Invalid report date range");
    if (start && end && (end - start) / 86400000 > 366) return fail(res, 400, "Report date range cannot exceed 367 days");
    if (academicYearId && !await AcademicYear.exists({ _id: academicYearId, tenantId: req.tenantId })) return fail(res, 404, "Academic year not found");
    let enrollmentIds = null;
    if (classId || sectionId || req.auth.role === "teacher") {
      const enrollmentFilter = { tenantId: req.tenantId, ...(academicYearId ? { academicYearId } : {}), ...(classId ? { classId } : {}), ...(sectionId ? { sectionId } : {}) };
      if (req.auth.role === "teacher") {
        const assignments = await TeacherAssignment.find({ tenantId: req.tenantId, teacherId: req.auth.userId, status: "active", ...(academicYearId ? { academicYearId } : {}), ...(classId ? { classId } : {}) }).select("academicYearId classId sectionId").lean();
        if (!assignments.length) return res.json({ success: true, data: [], summary: { invoiced: 0, paid: 0, outstanding: 0, postedPayments: 0, reversedPayments: 0 } });
        enrollmentFilter.$or = assignments.map((item) => ({ academicYearId: item.academicYearId, classId: item.classId, ...(item.sectionId ? { sectionId: item.sectionId } : {}) }));
      }
      enrollmentIds = await Enrollment.find(enrollmentFilter).distinct("_id");
    }
    const invoiceFilter = { tenantId: req.tenantId, ...(academicYearId ? { academicYearId } : {}), ...(enrollmentIds ? { enrollmentId: { $in: enrollmentIds } } : {}) };
    const invoices = await FeeInvoice.find(invoiceFilter).populate("studentId", "admissionNumber firstName lastName")
      .populate("academicYearId", "name").populate({ path: "enrollmentId", select: "classId sectionId", populate: [{ path: "classId", select: "name" }, { path: "sectionId", select: "name" }] }).lean();
    const invoiceIds = invoices.map((item) => item._id);
    const paymentFilter = { tenantId: req.tenantId, invoiceId: { $in: invoiceIds }, ...(start || end ? { paymentDate: { ...(start ? { $gte: start } : {}), ...(end ? { $lte: new Date(end.getTime() + 86400000 - 1) } : {}) } } : {}) };
    const payments = invoiceIds.length ? await FeePayment.find(paymentFilter).lean() : [];
    const byInvoice = new Map();
    for (const payment of payments) {
      const entry = byInvoice.get(String(payment.invoiceId)) || { posted: 0, reversed: 0, postedCount: 0, reversedCount: 0 };
      if (payment.status === "posted") { entry.posted += payment.amount; entry.postedCount += 1; }
      else { entry.reversed += payment.amount; entry.reversedCount += 1; }
      byInvoice.set(String(payment.invoiceId), entry);
    }
    const data = invoices.map((invoice) => ({ ...invoice, paymentSummary: byInvoice.get(String(invoice._id)) || { posted: 0, reversed: 0, postedCount: 0, reversedCount: 0 } }));
    const summary = data.reduce((total, invoice) => {
      total.invoiced += invoice.totalAmount;
      total.outstanding += Math.max(0, invoice.totalAmount - invoice.paidAmount);
      total.postedPayments += invoice.paymentSummary.posted;
      total.reversedPayments += invoice.paymentSummary.reversed;
      total.postedPaymentsCount += invoice.paymentSummary.postedCount;
      total.reversedPaymentsCount += invoice.paymentSummary.reversedCount;
      return total;
    }, { invoiced: 0, outstanding: 0, postedPayments: 0, reversedPayments: 0, postedPaymentsCount: 0, reversedPaymentsCount: 0 });
    for (const key of ["invoiced", "outstanding", "postedPayments", "reversedPayments"]) summary[key] = Math.round(summary[key] * 100) / 100;
    summary.netPayments = Math.round((summary.postedPayments - summary.reversedPayments) * 100) / 100;
    return res.json({ success: true, data, summary });
  } catch (error) { return next(error); }
};




export const getDashboardOverview = async (req, res, next) => {
  try {
    const { academicYearId } = req.query;
    if (academicYearId !== undefined && !validId(academicYearId)) {
      return fail(res, 400, "Invalid academic year ID");
    }

    const academicYear = academicYearId
      ? await AcademicYear.findOne({ _id: academicYearId, tenantId: req.tenantId }).select("_id name startDate endDate status").lean()
      : await AcademicYear.findOne({ tenantId: req.tenantId, status: "active" }).sort({ startDate: -1, _id: -1 }).select("_id name startDate endDate status").lean();

    if (academicYearId && !academicYear) return fail(res, 404, "Academic year not found");

    const tenantId = req.tenantId;
    const yearId = academicYear?._id;
    const today = new Date();
    const dayStart = new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate()));
    const dayEnd = new Date(dayStart.getTime() + 86400000 - 1);
    const trendStart = new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth() - 5, 1));

    const [
      activeStudents,
      totalStudents,
      activeStaff,
      teachingStaff,
      nonTeachingStaff,
      enrollmentCounts,
      todayAttendance,
      attendanceTrend,
      invoiceIds,
      publishedExamCount,
      latestPublishedExam,
    ] = await Promise.all([
      Student.countDocuments({ tenantId, status: "active" }),
      Student.countDocuments({ tenantId }),
      Staff.countDocuments({ tenantId, employmentStatus: "active" }),
      Staff.countDocuments({ tenantId, employeeType: "teaching", employmentStatus: "active" }),
      Staff.countDocuments({ tenantId, employeeType: "non_teaching", employmentStatus: "active" }),
      yearId ? Enrollment.aggregate([
        { $match: { tenantId: new mongoose.Types.ObjectId(String(tenantId)), academicYearId: new mongoose.Types.ObjectId(String(yearId)) } },
        { $group: { _id: "$status", count: { $sum: 1 } } },
      ]) : Promise.resolve([]),
      yearId ? Attendance.aggregate([
        { $match: { tenantId: new mongoose.Types.ObjectId(String(tenantId)), academicYearId: new mongoose.Types.ObjectId(String(yearId)), date: { $gte: dayStart, $lte: dayEnd } } },
        { $group: { _id: "$status", count: { $sum: 1 } } },
      ]) : Promise.resolve([]),
      yearId ? Attendance.aggregate([
        { $match: { tenantId: new mongoose.Types.ObjectId(String(tenantId)), academicYearId: new mongoose.Types.ObjectId(String(yearId)), date: { $gte: trendStart, $lte: dayEnd } } },
        { $group: {
          _id: { $dateToString: { format: "%Y-%m", date: "$date", timezone: "UTC" } },
          present: { $sum: { $cond: [{ $eq: ["$status", "present"] }, 1, 0] } },
          late: { $sum: { $cond: [{ $eq: ["$status", "late"] }, 1, 0] } },
          absent: { $sum: { $cond: [{ $eq: ["$status", "absent"] }, 1, 0] } },
          excused: { $sum: { $cond: [{ $eq: ["$status", "excused"] }, 1, 0] } },
          marked: { $sum: 1 },
        } },
        { $sort: { _id: 1 } },
      ]) : Promise.resolve([]),
      yearId ? FeeInvoice.find({ tenantId, academicYearId: yearId }).distinct("_id") : Promise.resolve([]),
      yearId ? Examination.countDocuments({ tenantId, academicYearId: yearId, status: "published" }) : Promise.resolve(0),
      yearId ? Examination.findOne({ tenantId, academicYearId: yearId, status: "published" }).sort({ startDate: -1, _id: -1 }).lean() : Promise.resolve(null),
    ]);

    const enrollmentSummary = { active: 0, completed: 0, transferred: 0, withdrawn: 0, total: 0 };
    for (const item of enrollmentCounts) {
      if (Object.hasOwn(enrollmentSummary, item._id)) enrollmentSummary[item._id] = item.count;
      enrollmentSummary.total += item.count;
    }

    const attendanceSummary = { present: 0, absent: 0, late: 0, excused: 0, marked: 0, attended: 0, percentage: null };
    for (const item of todayAttendance) {
      if (Object.hasOwn(attendanceSummary, item._id)) attendanceSummary[item._id] = item.count;
      attendanceSummary.marked += item.count;
    }
    attendanceSummary.attended = attendanceSummary.present + attendanceSummary.late;
    const consideredAttendance = attendanceSummary.attended + attendanceSummary.absent;
    attendanceSummary.percentage = consideredAttendance
      ? Math.round((attendanceSummary.attended / consideredAttendance) * 1000) / 10
      : null;

    const payments = invoiceIds.length ? await FeePayment.aggregate([
      { $match: { tenantId: new mongoose.Types.ObjectId(String(tenantId)), invoiceId: { $in: invoiceIds } } },
      { $group: {
        _id: "$status",
        amount: { $sum: "$amount" },
        count: { $sum: 1 },
      } },
    ]) : [];
    const feeSummary = { posted: 0, reversed: 0, net: 0, postedCount: 0, reversedCount: 0, outstanding: 0 };
    for (const payment of payments) {
      if (payment._id === "posted") {
        feeSummary.posted = payment.amount;
        feeSummary.postedCount = payment.count;
      } else if (payment._id === "reversed") {
        feeSummary.reversed = payment.amount;
        feeSummary.reversedCount = payment.count;
      }
    }
    feeSummary.net = Math.round((feeSummary.posted - feeSummary.reversed) * 100) / 100;
    feeSummary.posted = Math.round(feeSummary.posted * 100) / 100;
    feeSummary.reversed = Math.round(feeSummary.reversed * 100) / 100;

    const [invoiceTotals, resultContext] = await Promise.all([
      yearId ? FeeInvoice.aggregate([
        { $match: { tenantId: new mongoose.Types.ObjectId(String(tenantId)), academicYearId: new mongoose.Types.ObjectId(String(yearId)) } },
        { $group: {
          _id: null,
          outstanding: { $sum: { $max: [0, { $subtract: ["$totalAmount", "$paidAmount"] }] } },
          invoicePaidAmount: { $sum: "$paidAmount" },
          totalInvoiced: { $sum: "$totalAmount" },
          invoiceCount: { $sum: 1 },
        } },
      ]) : Promise.resolve([]),
      latestPublishedExam ? loadResultContext(tenantId, latestPublishedExam, { includeHistoricalEnrollments: true }) : Promise.resolve(null),
    ]);
    feeSummary.outstanding = Math.round((invoiceTotals[0]?.outstanding || 0) * 100) / 100;
    const invoicePaidAmount = Math.round((invoiceTotals[0]?.invoicePaidAmount || 0) * 100) / 100;
    const totalInvoiced = Math.round((invoiceTotals[0]?.totalInvoiced || 0) * 100) / 100;
    feeSummary.collectionRate = totalInvoiced > 0
      ? Math.round((invoicePaidAmount / totalInvoiced) * 1000) / 10
      : null;
    const reconciliationDifference = Math.round((feeSummary.net - invoicePaidAmount) * 100) / 100;
    feeSummary.reconciliation = {
      status: Math.abs(reconciliationDifference) < 0.01 ? "matched" : "attention_required",
      paymentNet: feeSummary.net,
      invoicePaidAmount,
      difference: reconciliationDifference,
      invoiceCount: invoiceTotals[0]?.invoiceCount || 0,
    };

    // Cross-collection leadership indicators. These are descriptive early-warning
    // signals; they are not presented as calibrated individual probabilities.
    const riskWindowStart = new Date(dayStart.getTime() - 29 * 86400000);
    // Only current placements in the selected academic year belong in the current attendance risk cohort.
    const activeEnrollmentIds = yearId
      ? await Enrollment.find({ tenantId, academicYearId: yearId, status: "active" }).distinct("_id")
      : [];
    const [publishedExams, feeTrend, attendanceRisk, enrollmentTrend] = await Promise.all([
      yearId ? Examination.find({ tenantId, academicYearId: yearId, status: "published" })
        .sort({ endDate: -1, _id: -1 }).limit(100).lean() : Promise.resolve([]),
      invoiceIds.length ? FeePayment.aggregate([
        { $match: {
          tenantId: new mongoose.Types.ObjectId(String(tenantId)),
          invoiceId: { $in: invoiceIds },
          $or: [
            { status: "posted", paymentDate: { $gte: trendStart, $lte: dayEnd } },
            { status: "reversed", reversedAt: { $gte: trendStart, $lte: dayEnd } },
          ],
        } },
        { $group: {
          _id: {
            month: { $dateToString: {
              format: "%Y-%m",
              date: { $cond: [{ $eq: ["$status", "reversed"] }, "$reversedAt", "$paymentDate"] },
              timezone: "UTC",
            } },
            status: "$status",
          },
          amount: { $sum: "$amount" }, count: { $sum: 1 },
        } },
        { $sort: { "_id.month": 1 } },
      ]) : Promise.resolve([]),
      yearId && activeEnrollmentIds.length ? Attendance.aggregate([
        { $match: {
          tenantId: new mongoose.Types.ObjectId(String(tenantId)),
          academicYearId: new mongoose.Types.ObjectId(String(yearId)),
          enrollmentId: { $in: activeEnrollmentIds },
          date: { $gte: riskWindowStart, $lte: dayEnd },
          status: { $in: ["present", "late", "absent"] },
        } },
        { $group: {
          _id: "$studentId",
          attended: { $sum: { $cond: [{ $in: ["$status", ["present", "late"]] }, 1, 0] } },
          absent: { $sum: { $cond: [{ $eq: ["$status", "absent"] }, 1, 0] } },
          recordedDays: { $sum: 1 },
        } },
        { $match: { recordedDays: { $gte: 5 } } },
        { $project: { attendanceRate: { $multiply: [{ $divide: ["$attended", "$recordedDays"] }, 100] }, recordedDays: 1 } },
      ]) : Promise.resolve([]),
      yearId ? Enrollment.aggregate([
        { $match: { tenantId: new mongoose.Types.ObjectId(String(tenantId)), academicYearId: new mongoose.Types.ObjectId(String(yearId)), enrollmentDate: { $gte: trendStart, $lte: dayEnd } } },
        { $group: { _id: { $dateToString: { format: "%Y-%m", date: "$enrollmentDate", timezone: "UTC" } }, newEnrollments: { $sum: 1 } } },
        { $sort: { _id: 1 } },
      ]) : Promise.resolve([]),
    ]);
    const performanceTrend = (await Promise.all(publishedExams.slice(0, 6).reverse().map(async (exam) => {
      const context = await loadResultContext(tenantId, exam, { includeHistoricalEnrollments: true });
      const students = context?.enrollments?.length || 0;
      return {
        examinationId: exam._id,
        examination: exam.name,
        date: exam.endDate,
        students,
        averagePercentage: context?.averagePercentage ?? null,
        passRate: students ? Math.round((context.passedCount / students) * 1000) / 10 : null,
      };
    }))).filter((item) => item.students > 0);
    const feeTrendByMonth = new Map();
    for (const item of feeTrend) {
      const month = item._id.month;
      const current = feeTrendByMonth.get(month) || { month, collected: 0, reversed: 0, paymentCount: 0 };
      if (item._id.status === "posted") current.collected += item.amount;
      if (item._id.status === "reversed") current.reversed += item.amount;
      current.paymentCount += item.count;
      feeTrendByMonth.set(month, current);
    }
    const lowAttendanceStudents = attendanceRisk.filter((item) => item.attendanceRate < 75).length;
    const attendanceRiskSummary = {
      windowDays: 30,
      minimumRecordedDays: 5,
      thresholdPercentage: 75,
      studentsAssessed: attendanceRisk.length,
      studentsBelowThreshold: lowAttendanceStudents,
      cohortRiskPercentage: attendanceRisk.length ? Math.round((lowAttendanceStudents / attendanceRisk.length) * 1000) / 10 : null,
    };

    const lowAttendanceRecords = attendanceRisk.filter((item) => item.attendanceRate < 75)
      .sort((left, right) => left.attendanceRate - right.attendanceRate);
    const flaggedStudentIds = lowAttendanceRecords.map((item) => item._id);
    const [flaggedStudents, flaggedEnrollments] = flaggedStudentIds.length ? await Promise.all([
      Student.find({ tenantId, _id: { $in: flaggedStudentIds } })
        .select("_id firstName lastName admissionNumber").lean(),
      Enrollment.find({ tenantId, academicYearId: yearId, status: "active", studentId: { $in: flaggedStudentIds } })
        .populate("classId", "name").populate("sectionId", "name")
        .select("studentId classId sectionId").lean(),
    ]) : [[], []];
    const studentById = new Map(flaggedStudents.map((item) => [String(item._id), item]));
    const enrollmentByStudent = new Map(flaggedEnrollments.map((item) => [String(item.studentId), item]));
    const attendanceWatchlist = lowAttendanceRecords.slice(0, 10).map((item) => {
      const student = studentById.get(String(item._id));
      const enrollment = enrollmentByStudent.get(String(item._id));
      return {
        studentId: item._id,
        name: student ? [student.firstName, student.lastName].filter(Boolean).join(" ") : "Student",
        admissionNumber: student?.admissionNumber || "",
        className: enrollment?.classId?.name || "—",
        sectionName: enrollment?.sectionId?.name || "",
        attendanceRate: Math.round(item.attendanceRate * 10) / 10,
        recordedDays: item.recordedDays,
      };
    });

    const latestExamByClass = new Map();
    for (const exam of publishedExams) {
      const key = String(exam.classId);
      if (!latestExamByClass.has(key)) latestExamByClass.set(key, exam);
    }
    const examIds = publishedExams.map((exam) => exam._id);
    const latestClassExams = [...latestExamByClass.values()];
    const latestClassExamIds = latestClassExams.map((exam) => exam._id);
    const [classRecords, subjectRecords] = examIds.length ? await Promise.all([
      ExamMark.find({ tenantId, examinationId: { $in: examIds } })
        .populate("examSubjectId", "maxMarks passMarks subjectId")
        .lean(),
      latestClassExamIds.length ? ExamMark.find({ tenantId, examinationId: { $in: latestClassExamIds } })
        .populate({ path: "examSubjectId", select: "maxMarks passMarks subjectId", populate: { path: "subjectId", select: "name" } })
        .lean() : Promise.resolve([]),
    ]) : [[], []];
    const classIds = [...new Set(publishedExams.map((exam) => String(exam.classId)))];
    const classDocs = classIds.length
      ? await SchoolClass.find({ tenantId, _id: { $in: classIds } }).select("_id name").lean()
      : [];
    const classNames = new Map(classDocs.map((item) => [String(item._id), item.name]));
    const classMetrics = new Map();
    for (const mark of classRecords) {
      const examSubject = mark.examSubjectId;
      if (!examSubject?.maxMarks) continue;
      const examKey = String(mark.examinationId);
      const studentKey = String(mark.enrollmentId);
      const students = classMetrics.get(examKey) || new Map();
      const metric = students.get(studentKey) || { obtained: 0, maximum: 0, passed: true };
      metric.obtained += mark.absent ? 0 : Number(mark.marksObtained || 0);
      metric.maximum += examSubject.maxMarks;
      if (mark.absent || Number(mark.marksObtained || 0) < examSubject.passMarks) metric.passed = false;
      students.set(studentKey, metric);
      classMetrics.set(examKey, students);
    }
    const classPerformance = latestClassExams.map((exam) => {
      const students = [...(classMetrics.get(String(exam._id))?.values() || [])].filter((item) => item.maximum > 0);
      if (!students.length) return null;
      const average = students.reduce((sum, item) => sum + (item.obtained / item.maximum) * 100, 0) / students.length;
      const passed = students.filter((item) => item.passed).length;
      return {
        examinationId: exam._id,
        examination: exam.name,
        classId: exam.classId,
        className: classNames.get(String(exam.classId)) || "Class",
        averagePercentage: Math.round(average * 10) / 10,
        passRate: Math.round((passed / students.length) * 1000) / 10,
        studentsAssessed: students.length,
      };
    }).filter(Boolean).sort((left, right) => left.averagePercentage - right.averagePercentage);

    // Project only a comparable same-class sequence; cross-class exam dates are not a valid time series.
    const academicProjectionByClass = new Map();
    for (const classId of classIds) {
      const history = publishedExams
        .filter((exam) => String(exam.classId) === classId)
        .sort((left, right) => new Date(left.endDate || left.startDate) - new Date(right.endDate || right.startDate))
        .map((exam) => {
          const students = [...(classMetrics.get(String(exam._id))?.values() || [])].filter((item) => item.maximum > 0);
          if (!students.length) return null;
          const average = students.reduce((sum, item) => sum + (item.obtained / item.maximum) * 100, 0) / students.length;
          return { examinationId: String(exam._id), examination: exam.name, date: exam.endDate || exam.startDate, averagePercentage: average, studentsAssessed: students.length };
        }).filter(Boolean);
      if (history.length < 3) continue;
      const points = history.map((item, index) => ({ x: index, y: item.averagePercentage }));
      const meanX = points.reduce((sum, point) => sum + point.x, 0) / points.length;
      const meanY = points.reduce((sum, point) => sum + point.y, 0) / points.length;
      const denominator = points.reduce((sum, point) => sum + ((point.x - meanX) ** 2), 0);
      const slope = denominator ? points.reduce((sum, point) => sum + ((point.x - meanX) * (point.y - meanY)), 0) / denominator : 0;
      const latest = history[history.length - 1];
      academicProjectionByClass.set(classId, {
        classId,
        className: classNames.get(classId) || "Class",
        status: "projected",
        observedExaminations: history.length,
        latestAveragePercentage: Math.round(latest.averagePercentage * 10) / 10,
        projectedNextAveragePercentage: Math.round(Math.max(0, Math.min(100, latest.averagePercentage + slope)) * 10) / 10,
        changePerAssessment: Math.round(slope * 10) / 10,
        confidence: history.length >= 4 ? "low-to-moderate" : "low",
        method: "linear trend across same-class published examination averages",
        evidence: history.map(({ examinationId, examination, date, averagePercentage, studentsAssessed }) => ({
          examinationId, examination, date, averagePercentage: Math.round(averagePercentage * 10) / 10, studentsAssessed,
        })),
      });
    }
    const academicOutcomeForecast = academicProjectionByClass.size ? {
      status: "available",
      minimumComparableExaminations: 3,
      classesProjected: [...academicProjectionByClass.values()],
      caveat: "A descriptive next-assessment extrapolation, not a student-level prediction or calibrated probability. Assessment difficulty, cohort changes and teaching conditions can materially affect outcomes.",
    } : {
      status: "insufficient_data",
      minimumComparableExaminations: 3,
      classesProjected: [],
      reason: "At least three published examinations with marks in the same class are required. Results from different classes are not combined into a time series.",
    };
    const subjectMetrics = new Map();
    const academicStudentMetrics = new Map();
    for (const mark of subjectRecords) {
      const examSubject = mark.examSubjectId;
      if (!examSubject?.maxMarks) continue;
      const subjectId = String(examSubject.subjectId?._id || examSubject.subjectId || "");
      if (!subjectId) continue;
      const score = mark.absent ? 0 : Number(mark.marksObtained || 0);
      const percentage = (score / examSubject.maxMarks) * 100;
      const metric = subjectMetrics.get(subjectId) || {
        subjectId, subjectName: examSubject.subjectId?.name || "Subject",
        total: 0, count: 0, passed: 0, classes: new Set(), examinations: new Set(),
      };
      metric.total += percentage;
      metric.count += 1;
      if (!mark.absent && score >= examSubject.passMarks) metric.passed += 1;
      const markExam = latestClassExams.find((exam) => String(exam._id) === String(mark.examinationId));
      if (markExam) metric.classes.add(String(markExam.classId));
      metric.examinations.add(String(mark.examinationId));
      subjectMetrics.set(subjectId, metric);

      const enrollmentKey = String(mark.enrollmentId);
      const studentMetric = academicStudentMetrics.get(enrollmentKey) || {
        enrollmentId: mark.enrollmentId, studentId: mark.studentId,
        totalPercentage: 0, assessedSubjects: 0, failedSubjects: 0,
      };
      studentMetric.totalPercentage += percentage;
      studentMetric.assessedSubjects += 1;
      if (mark.absent || score < examSubject.passMarks) studentMetric.failedSubjects += 1;
      academicStudentMetrics.set(enrollmentKey, studentMetric);
    }
    const subjectPerformance = [...subjectMetrics.values()].map((metric) => ({
      subjectId: metric.subjectId,
      subjectName: metric.subjectName,
      averagePercentage: Math.round((metric.total / metric.count) * 10) / 10,
      passRate: Math.round((metric.passed / metric.count) * 1000) / 10,
      studentsAssessed: metric.count,
      classesRepresented: metric.classes.size,
      examinationsRepresented: metric.examinations.size,
    })).sort((left, right) => left.averagePercentage - right.averagePercentage);

    // Descriptive review list only: never infer academic risk for a student who is not currently enrolled.
    const academicSupportCandidates = [...academicStudentMetrics.values()].filter((item) =>
      item.assessedSubjects > 0 &&
      (item.totalPercentage / item.assessedSubjects < 50 || item.failedSubjects >= 2)
    );
    const activeAcademicEnrollments = academicSupportCandidates.length && yearId
      ? await Enrollment.find({
        tenantId, academicYearId: yearId, status: "active",
        _id: { $in: academicSupportCandidates.map((item) => item.enrollmentId) },
      }).populate("classId", "name").populate("sectionId", "name")
        .select("studentId classId sectionId").lean()
      : [];
    const academicStudentIds = activeAcademicEnrollments.map((item) => item.studentId);
    const academicStudents = academicStudentIds.length
      ? await Student.find({ tenantId, _id: { $in: academicStudentIds } })
        .select("_id firstName lastName admissionNumber").lean()
      : [];
    const academicStudentById = new Map(academicStudents.map((item) => [String(item._id), item]));
    const activeAcademicByEnrollment = new Map(activeAcademicEnrollments.map((item) => [String(item._id), item]));
    const academicSupportWatchlist = academicSupportCandidates
      .filter((item) => activeAcademicByEnrollment.has(String(item.enrollmentId)))
      .map((item) => {
        const enrollment = activeAcademicByEnrollment.get(String(item.enrollmentId));
        const student = academicStudentById.get(String(item.studentId));
        return {
          studentId: item.studentId,
          enrollmentId: item.enrollmentId,
          name: student ? [student.firstName, student.lastName].filter(Boolean).join(" ") : "Student",
          admissionNumber: student?.admissionNumber || "",
          className: enrollment.classId?.name || "—",
          sectionName: enrollment.sectionId?.name || "",
          averagePercentage: Math.round((item.totalPercentage / item.assessedSubjects) * 10) / 10,
          assessedSubjects: item.assessedSubjects,
          failedSubjects: item.failedSubjects,
          reviewReason: item.failedSubjects >= 2 ? "Multiple subject failures" : "Average below 50%",
        };
      })
      .sort((left, right) => left.averagePercentage - right.averagePercentage)
      .slice(0, 10);

    const leadershipInsights = [];
    if (feeSummary.reconciliation.status === "attention_required") {
      leadershipInsights.push({
        id: "fee-reconciliation",
        priority: "high",
        title: "Fee ledger needs reconciliation",
        detail: `Payment records and invoice balances differ by ${Math.abs(feeSummary.reconciliation.difference).toLocaleString("en-IN")} across ${feeSummary.reconciliation.invoiceCount} invoices.`,
        actionLabel: "Review finance",
        destination: "Fees & Payments",
        evidence: { difference: feeSummary.reconciliation.difference, invoices: feeSummary.reconciliation.invoiceCount },
      });
    }
    if (attendanceRiskSummary.studentsBelowThreshold > 0) {
      leadershipInsights.push({
        id: "attendance-support",
        priority: "high",
        title: "Students need attendance support",
        detail: `${attendanceRiskSummary.studentsBelowThreshold} active students are below 75% attendance across at least five recorded days in the last 30 days.`,
        actionLabel: "Review attendance",
        destination: "Attendance Reports",
        evidence: { students: attendanceRiskSummary.studentsBelowThreshold, assessed: attendanceRiskSummary.studentsAssessed, thresholdPercentage: 75 },
      });
    }
    const weakestSubject = subjectPerformance[0];
    if (weakestSubject && (weakestSubject.passRate < 60 || weakestSubject.averagePercentage < 50)) {
      leadershipInsights.push({
        id: "subject-outcome",
        priority: "review",
        title: "Review subject-level outcomes",
        detail: `${weakestSubject.subjectName} has a ${weakestSubject.passRate}% pass rate and ${weakestSubject.averagePercentage}% average in the latest published examination.`,
        actionLabel: "Review examinations",
        destination: "Examinations",
        evidence: { subjectId: weakestSubject.subjectId, passRate: weakestSubject.passRate, averagePercentage: weakestSubject.averagePercentage, studentsAssessed: weakestSubject.studentsAssessed },
      });
    }
    const weakestClass = classPerformance[0];
    if (weakestClass && (weakestClass.averagePercentage < 50 || weakestClass.passRate < 60)) {
      leadershipInsights.push({
        id: "class-outcome",
        priority: "review",
        title: "Class performance merits review",
        detail: `${weakestClass.className} recorded a ${weakestClass.averagePercentage}% average and ${weakestClass.passRate}% pass rate in its latest published examination.`,
        actionLabel: "Review examinations",
        destination: "Examinations",
        evidence: { classId: weakestClass.classId, averagePercentage: weakestClass.averagePercentage, passRate: weakestClass.passRate, studentsAssessed: weakestClass.studentsAssessed },
      });
    }
    if (academicSupportWatchlist.length > 0) {
      leadershipInsights.push({
        id: "academic-support",
        priority: "review",
        title: "Students may need academic support",
        detail: `${academicSupportWatchlist.length} currently active students meet the published-result review criteria: average below 50% or at least two failed/absent subjects.`,
        actionLabel: "Review academic support",
        destination: "Examinations",
        evidence: { students: academicSupportWatchlist.length, criteria: "Latest published examination for each class; active enrollments only." },
      });
    }
    if (feeSummary.collectionRate != null && feeSummary.collectionRate < 70) {
      leadershipInsights.push({
        id: "fee-collection-progress",
        priority: "review",
        title: "Fee collection progress is below review threshold",
        detail: `${feeSummary.collectionRate}% of the current year's invoiced amount is reflected as paid on invoices.`,
        actionLabel: "Review fee collection",
        destination: "Fees & Payments",
        evidence: { collectionRate: feeSummary.collectionRate, totalInvoiced, invoicePaidAmount },
      });
    }
    leadershipInsights.sort((left, right) => (left.priority === "high" ? 0 : 1) - (right.priority === "high" ? 0 : 1));

    const publishedExamIds = yearId ? await Examination.distinct("_id", { tenantId, academicYearId: yearId, status: "published" }) : [];
    const [examMarkCount, examsWithMarks, examSubjectCount, attendanceCoverage, invoiceCount, recentPaymentCount, recentEnrollmentCount, activeEnrollmentCount] = await Promise.all([
      publishedExamIds.length ? ExamMark.countDocuments({ tenantId, examinationId: { $in: publishedExamIds } }) : Promise.resolve(0),
      publishedExamIds.length ? ExamMark.distinct("examinationId", { tenantId, examinationId: { $in: publishedExamIds } }).then((ids) => ids.length) : Promise.resolve(0),
      publishedExamIds.length ? ExamSubject.countDocuments({ tenantId, examinationId: { $in: publishedExamIds } }) : Promise.resolve(0),
      yearId ? Attendance.aggregate([
        { $match: { tenantId: new mongoose.Types.ObjectId(String(tenantId)), academicYearId: new mongoose.Types.ObjectId(String(yearId)), enrollmentId: { $in: activeEnrollmentIds }, date: { $gte: riskWindowStart, $lte: dayEnd }, status: { $in: ["present", "late", "absent"] } } },
        { $group: { _id: "$studentId", recordedDays: { $sum: 1 } } },
        { $group: { _id: null, studentsWithAttendance: { $sum: 1 }, studentsMeetingMinimumDays: { $sum: { $cond: [{ $gte: ["$recordedDays", 5] }, 1, 0] } }, attendanceRecords: { $sum: "$recordedDays" } } },
      ]) : Promise.resolve([]),
      yearId ? FeeInvoice.countDocuments({ tenantId, academicYearId: yearId }) : Promise.resolve(0),
      invoiceIds.length ? FeePayment.countDocuments({ tenantId, invoiceId: { $in: invoiceIds }, $or: [
        { status: "posted", paymentDate: { $gte: trendStart, $lte: dayEnd } },
        { status: "reversed", reversedAt: { $gte: trendStart, $lte: dayEnd } },
      ] }) : Promise.resolve(0),
      yearId ? Enrollment.countDocuments({ tenantId, academicYearId: yearId, enrollmentDate: { $gte: trendStart, $lte: dayEnd } }) : Promise.resolve(0),
      yearId ? Enrollment.countDocuments({ tenantId, academicYearId: yearId, status: "active" }) : Promise.resolve(0),
    ]);
    const attendanceCoverageSummary = attendanceCoverage[0] || { studentsWithAttendance: 0, studentsMeetingMinimumDays: 0, attendanceRecords: 0 };
    const attendanceCoverageRate = activeEnrollmentCount
      ? Math.round((attendanceCoverageSummary.studentsMeetingMinimumDays / activeEnrollmentCount) * 1000) / 10
      : 0;
    const financeNeedsReconciliation = feeSummary.reconciliation.status === "attention_required";
    const currentMonthKeyForCoverage = `${today.getUTCFullYear()}-${String(today.getUTCMonth() + 1).padStart(2, "0")}`;
    const currentMonthPaymentCount = feeTrendByMonth.get(currentMonthKeyForCoverage)?.paymentCount || 0;
    const dataCoverage = {
      academic: {
        status: publishedExamCount === 0 ? "no_records" : examMarkCount === 0 ? "insufficient_data" : examsWithMarks < 2 ? "available" : "ready",
        publishedExaminations: publishedExamCount,
        examinationsWithMarks: examsWithMarks,
        examSubjects: examSubjectCount,
        marksRecorded: examMarkCount,
        minimumExaminationsForTrend: 2,
        detail: publishedExamCount === 0 ? "No published examinations in the selected academic year." : examMarkCount === 0 ? "Published examinations exist, but no marks have been recorded." : examsWithMarks < 2 ? "Results are available; at least two published examinations with marks are needed for an academic trend." : "At least two published examinations with marks are available for academic and class-level comparisons.",
      },
      attendance: {
        status: activeEnrollmentCount === 0 || attendanceCoverageSummary.attendanceRecords === 0 ? "no_records" : attendanceCoverageSummary.studentsMeetingMinimumDays === 0 ? "insufficient_data" : attendanceCoverageRate < 70 ? "available" : "ready",
        activeEnrollments: activeEnrollmentCount,
        attendanceRecordsLast30Days: attendanceCoverageSummary.attendanceRecords,
        studentsWithAttendance: attendanceCoverageSummary.studentsWithAttendance,
        studentsMeetingFiveDayMinimum: attendanceCoverageSummary.studentsMeetingMinimumDays,
        coveragePercentage: attendanceCoverageRate,
        minimumRecordedDaysPerStudent: 5,
        readinessCoveragePercentage: 70,
        detail: activeEnrollmentCount === 0 ? "No active enrollments exist in the selected academic year." : attendanceCoverageSummary.attendanceRecords === 0 ? "No attendance has been recorded in the last 30 days." : attendanceCoverageSummary.studentsMeetingMinimumDays === 0 ? "Attendance exists, but no student has the five recorded days needed for early-warning analysis." : attendanceCoverageRate < 70 ? "Some attendance history is available, but fewer than 70% of active enrollments meet the five-day minimum." : "At least 70% of active enrollments have five or more attendance records in the last 30 days.",
      },
      finance: {
        status: invoiceCount === 0 ? "no_records" : recentPaymentCount === 0 ? "insufficient_data" : financeNeedsReconciliation ? "attention_required" : "ready",
        invoices: invoiceCount,
        paymentsLastSixMonths: recentPaymentCount,
        paymentsCurrentMonth: currentMonthPaymentCount,
        invoiceCollectionRate: feeSummary.collectionRate,
        reconciliation: feeSummary.reconciliation.status,
        minimumPaymentsForRunRate: 3,
        minimumElapsedDaysForRunRate: 7,
        detail: invoiceCount === 0 ? "No fee invoices exist for the selected academic year." : recentPaymentCount === 0 ? "Invoices exist, but no posted or reversed payment activity was recorded in the last six months." : financeNeedsReconciliation ? "Payment ledger totals do not match invoice paid balances. Reconcile the finance records before relying on collection analysis." : "Invoice and payment records are available and the payment ledger reconciles with invoice balances.",
      },
      enrollment: {
        status: activeEnrollmentCount === 0 ? "no_records" : recentEnrollmentCount === 0 ? "insufficient_data" : recentEnrollmentCount < 3 ? "available" : "ready",
        activeEnrollments: activeEnrollmentCount,
        newEnrollmentsLastSixMonths: recentEnrollmentCount,
        minimumForRunRate: 3,
        minimumElapsedDaysForRunRate: 7,
        detail: activeEnrollmentCount === 0 ? "No active enrollments exist in the selected academic year." : recentEnrollmentCount === 0 ? "Active students exist, but no enrollment dates fall within the last six months." : recentEnrollmentCount < 3 ? "Recent admissions are present; at least three are needed for the enrollment run-rate estimate." : "At least three recent admissions are available for enrollment momentum and a possible run-rate estimate.",
      },
    };

    const currentMonthKey = `${today.getUTCFullYear()}-${String(today.getUTCMonth() + 1).padStart(2, "0")}`;
    const elapsedDays = today.getUTCDate();
    const daysInMonth = new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth() + 1, 0)).getUTCDate();
    const currentMonthFees = feeTrendByMonth.get(currentMonthKey);
    const currentMonthEnrollments = enrollmentTrend.find((item) => item._id === currentMonthKey)?.newEnrollments || 0;
    const feeForecast = elapsedDays >= 7 && (currentMonthFees?.paymentCount || 0) >= 3 ? {
      status: "available",
      month: currentMonthKey,
      observedNet: Math.round(((currentMonthFees.collected || 0) - (currentMonthFees.reversed || 0)) * 100) / 100,
      projectedMonthEndNet: Math.round((((currentMonthFees.collected || 0) - (currentMonthFees.reversed || 0)) / elapsedDays * daysInMonth) * 100) / 100,
      elapsedDays,
      daysInMonth,
      transactionsObserved: currentMonthFees.paymentCount,
      method: "month-to-date net payment run rate",
      confidence: "low",
      caveat: "Assumes the current month's net collection pace continues. Payment timing, reversals and late-month collection patterns can materially change the result.",
    } : {
      status: "insufficient_data",
      month: currentMonthKey,
      elapsedDays,
      transactionsObserved: currentMonthFees?.paymentCount || 0,
      requiredElapsedDays: 7,
      requiredTransactions: 3,
      reason: "A fee run-rate projection requires at least seven elapsed days and three posted or reversed payment transactions in the current month.",
    };
    const enrollmentForecast = elapsedDays >= 7 && currentMonthEnrollments >= 3 ? {
      status: "available",
      month: currentMonthKey,
      observedNewEnrollments: currentMonthEnrollments,
      projectedMonthEndEnrollments: Math.round((currentMonthEnrollments / elapsedDays * daysInMonth) * 10) / 10,
      elapsedDays,
      daysInMonth,
      method: "month-to-date enrollment run rate",
      confidence: "low",
      caveat: "Assumes the current month's enrollment pace continues. This is not a demand forecast and does not account for withdrawals or future admissions.",
    } : {
      status: "insufficient_data",
      month: currentMonthKey,
      elapsedDays,
      observedNewEnrollments: currentMonthEnrollments,
      requiredElapsedDays: 7,
      requiredEnrollments: 3,
      reason: "An enrollment run-rate projection requires at least seven elapsed days and three new enrollment records in the current month.",
    };
    const explainableForecasts = {
      feeCollection: feeForecast,
      enrollment: enrollmentForecast,
      academicOutcomes: academicOutcomeForecast,
      individualAttendanceRisk: {
        status: "not_projected",
        reason: "The current attendance indicator is an early-warning review rule, not a calibrated probability of future absence.",
      },
      methodology: "Run-rate estimates use current-month activity divided by elapsed calendar days and multiplied by days in the month. They are low-confidence extrapolations, not statistically calibrated forecasts.",
    };

    const latestResult = resultContext ? {
      examinationId: latestPublishedExam._id,
      name: latestPublishedExam.name,
      averagePercentage: resultContext.averagePercentage,
      passed: resultContext.passedCount,
      failed: resultContext.failedCount,
      students: resultContext.enrollments.length,
      passRate: resultContext.enrollments.length
        ? Math.round((resultContext.passedCount / resultContext.enrollments.length) * 1000) / 10
        : null,
    } : null;

    return res.status(200).json({
      success: true,
      data: {
        generatedAt: new Date().toISOString(),
        academicYear: academicYear ? { id: academicYear._id, name: academicYear.name, status: academicYear.status } : null,
        students: { total: totalStudents, active: activeStudents },
        enrollments: enrollmentSummary,
        staff: { totalActive: activeStaff, teaching: teachingStaff, nonTeaching: nonTeachingStaff },
        attendance: {
          date: dayStart.toISOString().slice(0, 10),
          today: attendanceSummary,
          trend: attendanceTrend.map((item) => ({
            month: item._id, present: item.present, late: item.late,
            absent: item.absent, excused: item.excused, marked: item.marked,
          })),
        },
        fees: feeSummary,
        examinations: { published: publishedExamCount, latestResult },
        analytics: {
          performanceTrend,
          feeTrend: [...feeTrendByMonth.values()].map((item) => ({
            month: item.month,
            collected: Math.round(item.collected * 100) / 100,
            reversed: Math.round(item.reversed * 100) / 100,
            net: Math.round((item.collected - item.reversed) * 100) / 100,
            paymentCount: item.paymentCount,
          })),
          enrollmentTrend: enrollmentTrend.map((item) => ({ month: item._id, newEnrollments: item.newEnrollments })),
          attendanceRisk: { ...attendanceRiskSummary, students: attendanceWatchlist },
          classPerformance,
          subjectPerformance,
          academicSupport: {
            studentsFlagged: academicSupportWatchlist.length,
            students: academicSupportWatchlist,
            criteria: "Current active enrollments with a latest-per-class published examination average below 50%, or at least two failed/absent subjects. Descriptive review criteria, not a prediction.",
          },
          leadershipInsights,
          forecasts: explainableForecasts,
          dataCoverage,
          leadershipInsightsMethodology: "These are transparent review prompts based on fixed operational thresholds: fee reconciliation differences, attendance below 75% with at least five recorded days, subject average below 50% or pass rate below 60%, class average below 50% or pass rate below 60%, and invoice collection below 70%. They are not calibrated forecasts or automated decisions.",
          academicMethodology: "Class comparisons use each class's latest published examination. Subject comparisons combine the latest published examination for each class, normalizing marks against subject maximums; absent students are counted as zero. Academic support includes only currently active enrollments and is a descriptive review list, not a prediction. Small cohorts should be interpreted cautiously.",
          riskMethodology: "Descriptive current-cohort indicator: students with an active enrollment in the selected academic year, at least five recorded attendance days in the last 30 days, and a present-or-late rate below 75%. This is not an individual prediction or calibrated probability.",
        },
      },
    });
  } catch (error) {
    return next(error);
  }
};
