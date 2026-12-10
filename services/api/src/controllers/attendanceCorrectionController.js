import mongoose from "mongoose";
import Attendance from "../models/Attendance.js";
import AttendanceCorrection from "../models/AttendanceCorrection.js";
import AttendanceCorrectionAudit from "../models/AttendanceCorrectionAudit.js";
import Enrollment from "../models/Enrollment.js";
import AcademicYear from "../models/AcademicYear.js";
import AcademicTerm from "../models/AcademicTerm.js";
import TeacherAssignment from "../models/TeacherAssignment.js";
import { enqueueStudentScopedNotification } from "../services/notificationEnqueueService.js";

const STATUSES = ["present", "absent", "late", "excused"];
const validId = (value) => mongoose.isValidObjectId(value);
const invalid = (res, message) => res.status(400).json({ success: false, message });
const parseDay = (value) => {
  if (typeof value !== "string" || !/^[0-9]{4}-[0-9]{2}-[0-9]{2}$/.test(value)) return null;
  const date = new Date(`${value}T00:00:00.000Z`);
  return Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== value ? null : date;
};
const snapshot = (value) => value ? { status: value.status, remarks: value.remarks || "" } : null;
const actor = (req) => ({ actorId: req.auth.userId, actorRole: req.auth.role });

const canRequestForEnrollment = async (req, enrollment) => {
  if (req.auth.role !== "teacher") return true;
  return Boolean(await TeacherAssignment.exists({
    tenantId: req.tenantId, teacherId: req.auth.userId,
    academicYearId: enrollment.academicYearId, classId: enrollment.classId,
    status: "active",
    ...(enrollment.sectionId ? { $or: [{ sectionId: null }, { sectionId: enrollment.sectionId }] } : { sectionId: null }),
  }));
};

export const createAttendanceCorrection = async (req, res, next) => {
  const body = req.body || {};
  if (!validId(body.enrollmentId)) return invalid(res, "A valid enrollment is required");
  const date = parseDay(body.date);
  if (!date) return invalid(res, "Provide a valid attendance date in YYYY-MM-DD format");
  if (!STATUSES.includes(body.proposedStatus)) return invalid(res, "Provide a valid proposed attendance status");
  if (body.proposedRemarks !== undefined && (typeof body.proposedRemarks !== "string" || body.proposedRemarks.trim().length > 300)) return invalid(res, "Remarks must be 300 characters or fewer");
  if (typeof body.reason !== "string" || body.reason.trim().length < 5 || body.reason.trim().length > 500) return invalid(res, "A correction reason of 5 to 500 characters is required");
  if (["tenantId", "studentId", "attendanceId", "requestedBy", "requestedRole", "status"].some((key) => Object.hasOwn(body, key))) return invalid(res, "School, student, requester and correction status are determined by the server");
  try {
    const enrollment = await Enrollment.findOne({ _id: body.enrollmentId, tenantId: req.tenantId, status: { $in: ["active", "completed", "transferred", "withdrawn"] } }).lean();
    if (!enrollment) return res.status(404).json({ success: false, message: "Enrollment not found" });
    if (!(await canRequestForEnrollment(req, enrollment))) return res.status(403).json({ success: false, message: "You are not assigned to this class or section" });
    const year = await AcademicYear.findOne({
      _id: enrollment.academicYearId, tenantId: req.tenantId,
    }).select("startDate endDate").lean();
    if (!year || date < new Date(year.startDate).setUTCHours(0, 0, 0, 0) || date > new Date(year.endDate).setUTCHours(0, 0, 0, 0)) {
      return invalid(res, "Attendance correction date must fall within the enrollment academic year");
    }
    const existing = await Attendance.findOne({ tenantId: req.tenantId, studentId: enrollment.studentId, date }).lean();
    const requestedTermId = body.academicTermId === undefined
      ? existing?.academicTermId || null
      : body.academicTermId || null;
    if (requestedTermId !== null && !validId(requestedTermId)) return invalid(res, "Invalid academic term ID");
    let academicTermId = null;
    if (requestedTermId) {
      const term = await AcademicTerm.findOne({
        _id: requestedTermId, tenantId: req.tenantId,
        academicYearId: enrollment.academicYearId, status: { $ne: "cancelled" },
      }).select("_id startDate endDate").lean();
      if (!term || date < new Date(term.startDate).setUTCHours(0, 0, 0, 0) || date > new Date(term.endDate).setUTCHours(0, 0, 0, 0)) {
        return invalid(res, "Attendance correction date must fall within the selected academic term");
      }
      academicTermId = term._id;
    }
    if (existing && String(existing.academicTermId || "") !== String(academicTermId || "")) {
      return res.status(409).json({ success: false, message: "Correction term must match the existing attendance record" });
    }
    if (existing && String(existing.enrollmentId) !== String(enrollment._id)) return res.status(409).json({ success: false, message: "Attendance belongs to a different enrollment context" });
    const expectedRevision = existing ? Number(body.expectedRevision) : Number(body.expectedRevision ?? 0);
    if (!Number.isInteger(expectedRevision) || expectedRevision < 0 || (existing && expectedRevision !== (existing.revision || 1))) return res.status(409).json({ success: false, message: "Attendance changed. Reload the register before requesting a correction." });
    const previous = snapshot(existing);
    const proposed = { status: body.proposedStatus, remarks: (body.proposedRemarks || "").trim() };
    if (previous && previous.status === proposed.status && previous.remarks === proposed.remarks) return invalid(res, "The proposed correction does not change attendance");
    const session = await mongoose.startSession();
    let correction;
    try {
      await session.withTransaction(async () => {
        [correction] = await AttendanceCorrection.create([{
          tenantId: req.tenantId, attendanceId: existing?._id || null,
          studentId: enrollment.studentId, enrollmentId: enrollment._id,
          academicYearId: enrollment.academicYearId, academicTermId,
          classId: enrollment.classId, sectionId: enrollment.sectionId || null,
          date, action: existing ? "update" : "create", previous, proposed,
          expectedRevision, reason: body.reason.trim(),
          requestedBy: req.auth.userId, requestedRole: req.auth.role,
        }], { session });
        await AttendanceCorrectionAudit.create([{
          tenantId: req.tenantId, correctionId: correction._id, attendanceId: existing?._id || null,
          studentId: enrollment.studentId, action: "requested", previous, current: proposed,
          ...actor(req), note: body.reason.trim(),
        }], { session });
      });
    } finally { await session.endSession(); }
    return res.status(201).json({ success: true, data: correction });
  } catch (error) {
    if (error.code === 11000) return res.status(409).json({ success: false, message: "A pending correction already exists for this student and date" });
    if (error.name === "ValidationError" || error.name === "CastError") return res.status(400).json({ success: false, message: "One or more correction fields are invalid", fields: Object.keys(error.errors || {}) });
    return next(error);
  }
};

export const listAttendanceCorrections = async (req, res, next) => {
  try {
    const filter = { tenantId: req.tenantId };
    if (req.query.status !== undefined) {
      if (!["pending", "approved", "rejected", "withdrawn"].includes(req.query.status)) return invalid(res, "Invalid correction status");
      filter.status = req.query.status;
    }
    if (req.query.studentId !== undefined) {
      if (!validId(req.query.studentId)) return invalid(res, "Invalid student ID");
      filter.studentId = req.query.studentId;
    }
    if (req.query.date !== undefined) {
      const date = parseDay(req.query.date);
      if (!date) return invalid(res, "Invalid attendance date");
      filter.date = date;
    }
    if (req.auth.role === "teacher") filter.requestedBy = req.auth.userId;
    const data = await AttendanceCorrection.find(filter)
      .populate("studentId", "firstName lastName admissionNumber")
      .populate("requestedBy", "firstName lastName role")
      .populate("decidedBy", "firstName lastName role")
      .sort({ createdAt: -1, _id: -1 }).limit(200).lean();
    return res.status(200).json({ success: true, data });
  } catch (error) { return next(error); }
};

export const getAttendanceCorrection = async (req, res, next) => {
  try {
    if (!validId(req.params.correctionId)) return invalid(res, "Invalid correction ID");
    const data = await AttendanceCorrection.findOne({ _id: req.params.correctionId, tenantId: req.tenantId })
      .populate("studentId", "firstName lastName admissionNumber")
      .populate("requestedBy", "firstName lastName role")
      .populate("decidedBy", "firstName lastName role").lean();
    if (!data || (req.auth.role === "teacher" && String(data.requestedBy?._id || data.requestedBy) !== String(req.auth.userId))) return res.status(404).json({ success: false, message: "Correction request not found" });
    const audit = await AttendanceCorrectionAudit.find({ tenantId: req.tenantId, correctionId: data._id }).sort({ createdAt: 1 }).lean();
    return res.status(200).json({ success: true, data, audit });
  } catch (error) { return next(error); }
};

const decideAttendanceCorrection = async (req, res, next, decision) => {
  if (!validId(req.params.correctionId)) return invalid(res, "Invalid correction ID");
  const note = typeof req.body?.note === "string" ? req.body.note.trim() : "";
  if (req.body && Object.keys(req.body).some((key) => key !== "note")) return invalid(res, "Only a decision note may be provided");
  if (note.length > 500) return invalid(res, "Decision note must be 500 characters or fewer");
  if (decision === "rejected" && note.length < 5) return invalid(res, "A rejection explanation of at least 5 characters is required");
  const session = await mongoose.startSession();
  let result = null;
  let failure = null;
  try {
    await session.withTransaction(async () => {
      const correction = await AttendanceCorrection.findOne({ _id: req.params.correctionId, tenantId: req.tenantId, status: "pending" }).session(session).lean();
      if (!correction) { failure = [404, "Pending correction request not found"]; return; }
      if (String(correction.requestedBy) === String(req.auth.userId)) { failure = [403, "You cannot approve or reject your own correction request"]; return; }
      const current = await Attendance.findOne({ tenantId: req.tenantId, studentId: correction.studentId, date: correction.date }).session(session).lean();
      if (correction.action === "create") {
        if (current || correction.expectedRevision !== 0) { failure = [409, "Attendance now exists. Submit a new correction request against the current record."]; return; }
      } else if (!current || String(current._id) !== String(correction.attendanceId) || (current.revision || 1) !== correction.expectedRevision) {
        failure = [409, "Attendance changed after this request. Submit a new correction request against the current record."]; return;
      }
      if (decision === "approved") {
        if (correction.action === "create") {
          const [created] = await Attendance.create([{
            tenantId: correction.tenantId, studentId: correction.studentId, enrollmentId: correction.enrollmentId,
            academicYearId: correction.academicYearId, academicTermId: correction.academicTermId,
            classId: correction.classId, sectionId: correction.sectionId, date: correction.date,
            status: correction.proposed.status, remarks: correction.proposed.remarks,
            markedBy: correction.requestedBy, updatedBy: req.auth.userId, revision: 1,
          }], { session });
          result = created.toObject();
        } else {
          const updated = await Attendance.findOneAndUpdate({
            _id: current._id, tenantId: req.tenantId,
            revision: current.revision === undefined ? { $exists: false } : correction.expectedRevision,
          }, {
            $set: { status: correction.proposed.status, remarks: correction.proposed.remarks, updatedBy: req.auth.userId },
            $inc: { revision: 1 },
          }, { new: true, runValidators: true, session }).lean();
          if (!updated) { failure = [409, "Attendance changed during approval. Reload and submit a new correction."]; return; }
          result = updated;
        }
      } else result = current;
      const updatedRequest = await AttendanceCorrection.findOneAndUpdate({ _id: correction._id, tenantId: req.tenantId, status: "pending" }, {
        $set: { status: decision, decidedBy: req.auth.userId, decidedRole: req.auth.role, decidedAt: new Date(), decisionNote: note },
      }, { new: true, runValidators: true, session }).lean();
      if (!updatedRequest) { failure = [409, "Correction request was already decided"]; return; }
      await AttendanceCorrectionAudit.create([{
        tenantId: req.tenantId, correctionId: correction._id, attendanceId: result?._id || correction.attendanceId,
        studentId: correction.studentId, action: decision,
        previous: correction.previous, current: decision === "approved" ? correction.proposed : snapshot(current),
        ...actor(req), note,
      }], { session });
      if (decision === "approved" && correction.proposed.status === "absent" && correction.previous?.status !== "absent") {
        await enqueueStudentScopedNotification({
          tenantId: req.tenantId, enrollmentIds: [correction.enrollmentId],
          eventType: "attendance_absence", sourceType: "Attendance", sourceId: result?._id,
          eventKey: `attendance:${correction.studentId}:${correction.date.toISOString().slice(0, 10)}:absent`,
          title: "Student marked absent",
          body: `Attendance recorded as absent for ${correction.date.toISOString().slice(0, 10)}.`,
          link: "/portal?tab=attendance", session,
        });
      }
      result = { correction: updatedRequest, attendance: decision === "approved" ? result : null };
    });
    if (failure) return res.status(failure[0]).json({ success: false, message: failure[1] });
    return res.status(200).json({ success: true, data: result });
  } catch (error) {
    if (error.code === 11000) return res.status(409).json({ success: false, message: "Attendance already exists or another correction is pending" });
    if (error.name === "ValidationError" || error.name === "CastError") return invalid(res, "Correction decision is invalid");
    return next(error);
  } finally { await session.endSession(); }
};

export const approveAttendanceCorrection = (req, res, next) => decideAttendanceCorrection(req, res, next, "approved");
export const rejectAttendanceCorrection = (req, res, next) => decideAttendanceCorrection(req, res, next, "rejected");

export const withdrawAttendanceCorrection = async (req, res, next) => {
  if (!validId(req.params.correctionId)) return invalid(res, "Invalid correction ID");
  if (req.body && Object.keys(req.body).length) return invalid(res, "Withdrawal does not accept a request body");
  const session = await mongoose.startSession();
  let correction = null;
  try {
    await session.withTransaction(async () => {
      correction = await AttendanceCorrection.findOneAndUpdate({
        _id: req.params.correctionId, tenantId: req.tenantId,
        requestedBy: req.auth.userId, status: "pending",
      }, { $set: { status: "withdrawn", decidedBy: req.auth.userId, decidedRole: req.auth.role, decidedAt: new Date() } }, { new: true, session });
      if (!correction) return;
      await AttendanceCorrectionAudit.create([{
        tenantId: req.tenantId, correctionId: correction._id, attendanceId: correction.attendanceId,
        studentId: correction.studentId, action: "withdrawn", previous: correction.previous,
        current: correction.previous, ...actor(req), note: "Withdrawn by requester",
      }], { session });
    });
    if (!correction) return res.status(404).json({ success: false, message: "Pending correction request not found" });
    return res.status(200).json({ success: true, data: correction });
  } catch (error) { return next(error); }
  finally { await session.endSession(); }
};
