import mongoose from "mongoose";
import { randomUUID } from "node:crypto";
import Examination from "../models/Examination.js";
import ExaminationResultApproval from "../models/ExaminationResultApproval.js";
import GradingScale from "../models/GradingScale.js";
import { loadResultContext } from "./examResultController.js";
import { acquireExaminationResultLock, releaseExaminationResultLock } from "../utils/examinationResultLock.js";
import { enqueueStudentScopedNotification } from "../services/notificationEnqueueService.js";

const validId = (value) => mongoose.isValidObjectId(value);
const errorResponse = (res, status, message, extra = {}) => res.status(status).json({ success: false, message, ...extra });

export const requestExaminationResultApproval = async (req, res, next) => {
  const examinationId = req.params.examinationId;
  if (!validId(examinationId)) return errorResponse(res, 400, "Invalid examination ID");
  const lockToken = randomUUID();
  let locked = false;
  try {
    const exam = await Examination.findOne({ _id: examinationId, tenantId: req.tenantId });
    if (!exam) return errorResponse(res, 404, "Examination not found");
    if (exam.status !== "completed") return errorResponse(res, 409, "Only completed examinations can be submitted for publication approval");
    locked = Boolean(await acquireExaminationResultLock({
      tenantId: req.tenantId, examinationId: exam._id, statuses: ["completed"], token: lockToken,
    }));
    if (!locked) return errorResponse(res, 409, "Marks are being saved or another publication action is in progress. Refresh and try again.");
    const context = await loadResultContext(req.tenantId, exam);
    if (!context.subjects.length || !context.enrollments.length) {
      return errorResponse(res, 409, "Results require at least one configured subject and one active enrollment");
    }
    if (context.incompleteCount > 0) {
      return errorResponse(res, 409, "Every active student must have marks or an absence record for every examination subject", { incompleteCount: context.incompleteCount });
    }
    const approval = await ExaminationResultApproval.create({
      tenantId: req.tenantId, examinationId: exam._id, examinationName: exam.name,
      requestedBy: req.auth.userId, requestedRole: req.auth.role,
    });
    return res.status(201).json({ success: true, message: "Results submitted for Principal approval", data: approval });
  } catch (error) {
    if (error.code === 11000) return errorResponse(res, 409, "A publication approval request is already pending for this examination");
    return next(error);
  } finally {
    if (locked) await releaseExaminationResultLock(req.tenantId, examinationId, lockToken);
  }
};

export const decideExaminationResultApproval = async (req, res, next) => {
  const { examinationId } = req.params;
  if (!validId(examinationId)) return errorResponse(res, 400, "Invalid examination ID");
  const decision = req.params.decision;
  if (!["approved", "rejected"].includes(decision)) return errorResponse(res, 400, "Invalid approval decision");
  const note = typeof req.body?.note === "string" ? req.body.note.trim() : "";
  if (req.body && Object.keys(req.body).some((key) => key !== "note")) return errorResponse(res, 400, "Only a decision note may be provided");
  if (note.length > 500 || (decision === "rejected" && note.length < 5)) {
    return errorResponse(res, 400, decision === "rejected" ? "A rejection explanation of at least 5 characters is required" : "Decision note must be 500 characters or fewer");
  }

  const lockToken = randomUUID();
  let locked = false;
  try {
    const approval = await ExaminationResultApproval.findOne({
      tenantId: req.tenantId, examinationId, status: "pending",
    });
    if (!approval) return errorResponse(res, 404, "Pending publication approval not found");
    if (String(approval.requestedBy) === String(req.auth.userId)) {
      return errorResponse(res, 403, "The requester cannot approve or reject their own publication request");
    }
    if (decision === "rejected") {
      const updated = await ExaminationResultApproval.findOneAndUpdate(
        { _id: approval._id, tenantId: req.tenantId, status: "pending" },
        { $set: { status: "rejected", decidedBy: req.auth.userId, decidedRole: req.auth.role, decidedAt: new Date(), decisionNote: note } },
        { new: true, runValidators: true }
      );
      if (!updated) return errorResponse(res, 409, "This approval request has already been decided");
      return res.status(200).json({ success: true, message: "Publication request rejected", data: updated });
    }

    locked = Boolean(await acquireExaminationResultLock({
      tenantId: req.tenantId, examinationId, statuses: ["completed"], token: lockToken,
    }));
    if (!locked) return errorResponse(res, 409, "The examination is no longer publishable or marks are being saved. Refresh and review again.");
    const exam = await Examination.findOne({ _id: examinationId, tenantId: req.tenantId, status: "completed" });
    if (!exam) return errorResponse(res, 409, "The examination is no longer in the completed state");
    const context = await loadResultContext(req.tenantId, exam);
    if (!context.subjects.length || !context.enrollments.length || context.incompleteCount > 0) {
      return errorResponse(res, 409, "Results changed after submission and are no longer complete. The request remains pending; correct the marks and review again.", { incompleteCount: context.incompleteCount });
    }
    const gradingScale = await GradingScale.findOne({ tenantId: req.tenantId, status: "active" }).lean();
    const gradingScaleSnapshot = gradingScale ? {
      gradingScaleId: gradingScale._id, name: gradingScale.name,
      bands: gradingScale.bands.map(({ grade, minPercentage, maxPercentage, description }) => ({
        grade, minPercentage, maxPercentage, description: description || "",
      })),
    } : null;

    const session = await mongoose.startSession();
    let published = null;
    let decided = null;
    try {
      await session.withTransaction(async () => {
        decided = await ExaminationResultApproval.findOneAndUpdate(
          { _id: approval._id, tenantId: req.tenantId, status: "pending" },
          { $set: { status: "approved", decidedBy: req.auth.userId, decidedRole: req.auth.role, decidedAt: new Date(), decisionNote: note } },
          { new: true, runValidators: true, session }
        );
        if (!decided) throw Object.assign(new Error("This approval request has already been decided"), { statusCode: 409 });
        published = await Examination.findOneAndUpdate(
          { _id: examinationId, tenantId: req.tenantId, status: "completed", resultLockToken: lockToken },
          { $set: { status: "published", gradingScaleSnapshot }, $unset: { resultLockToken: 1, resultLockExpiresAt: 1 } },
          { new: true, runValidators: true, session }
        );
        if (!published) throw Object.assign(new Error("The examination changed during approval; refresh and try again"), { statusCode: 409 });
        await enqueueStudentScopedNotification({
          tenantId: req.tenantId, enrollmentIds: context.enrollments.map((item) => item._id),
          eventType: "examination_results_published", sourceType: "Examination", sourceId: published._id,
          eventKey: `examination:${published._id}:results-published`,
          title: `Results published: ${published.name}`,
          body: `Results are now available for ${published.name}.`,
          link: "/portal?tab=results", session,
        });
      });
    } finally { await session.endSession(); }
    return res.status(200).json({
      success: true, message: "Examination results approved and published",
      data: { approval: decided, examinationId: published._id, status: published.status, studentCount: context.results.length },
    });
  } catch (error) {
    if (error.statusCode) return errorResponse(res, error.statusCode, error.message);
    return next(error);
  } finally {
    if (locked) await releaseExaminationResultLock(req.tenantId, examinationId, lockToken);
  }
};

export const getExaminationResultApproval = async (req, res, next) => {
  if (!validId(req.params.examinationId)) return errorResponse(res, 400, "Invalid examination ID");
  try {
    const data = await ExaminationResultApproval.findOne({
      tenantId: req.tenantId, examinationId: req.params.examinationId,
    }).sort({ createdAt: -1 }).populate("requestedBy", "firstName lastName role")
      .populate("decidedBy", "firstName lastName role").lean();
    return res.status(200).json({ success: true, data });
  } catch (error) { return next(error); }
};


export const listExaminationResultApprovals = async (req, res, next) => {
  try {
    const filter = { tenantId: req.tenantId };
    if (req.auth.role === "principal") filter.status = "pending";
    const data = await ExaminationResultApproval.find(filter)
      .sort({ createdAt: -1 }).limit(100)
      .populate("requestedBy", "firstName lastName role")
      .populate("decidedBy", "firstName lastName role").lean();
    return res.status(200).json({ success: true, data });
  } catch (error) { return next(error); }
};
