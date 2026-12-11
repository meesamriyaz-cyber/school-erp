import { Router } from "express";

import { getDatabaseStatus } from "../config/database.js";
import { getBackgroundWorkerHealth } from "../services/workerHealth.js";
import authenticate from "../middleware/authenticate.js";
import requireActiveTenant from "../middleware/requireActiveTenant.js";
import { authorizeRoles } from "../middleware/authorizeRoles.js";
import { listExaminationResultApprovals } from "../controllers/examinationResultApprovalController.js";
import authRoutes from "./authRoutes.js";
import platformRoutes from "./platformRoutes.js";
import schoolRoutes from "./schoolRoutes.js";
import studentRoutes from "./studentRoutes.js";
import academicYearRoutes from "./academicYearRoutes.js";
import academicTermRoutes from "./academicTermRoutes.js";
import classSubjectRoutes from "./classSubjectRoutes.js";
import schoolClassRoutes from "./schoolClassRoutes.js";
import sectionRoutes from "./sectionRoutes.js";
import enrollmentRoutes from "./enrollmentRoutes.js";
import attendanceRoutes from "./attendanceRoutes.js";
import attendanceCorrectionRoutes from "./attendanceCorrectionRoutes.js";
import subjectRoutes from "./subjectRoutes.js";
import teacherAssignmentRoutes from "./teacherAssignmentRoutes.js";
import timetableRoutes from "./timetableRoutes.js";
import academicScheduleRoutes from "./academicScheduleRoutes.js";
import examRoutes from "./examRoutes.js";
import examMarkRoutes from "./examMarkRoutes.js";
import gradingScaleRoutes from "./gradingScaleRoutes.js";
import guardianRoutes from "./guardianRoutes.js";
import studentGuardianRoutes from "./studentGuardianRoutes.js";
import portalRoutes from "./portalRoutes.js";
import homeworkRoutes from "./homeworkRoutes.js";
import homeworkSubmissionRoutes from "./homeworkSubmissionRoutes.js";
import feeRoutes from "./feeRoutes.js";
import staffRoutes from "./staffRoutes.js";
import announcementRoutes from "./announcementRoutes.js";
import broadcastRoutes from "./broadcastRoutes.js";
import notificationRoutes from "./notificationRoutes.js";
import messagingRoutes from "./messagingRoutes.js";
import messagingExportRoutes from "./messagingExportRoutes.js";
import guardianCommunicationRoutes from "./guardianCommunicationRoutes.js";
import twilioWebhookRoutes from "./twilioWebhookRoutes.js";
import certificateRoutes from "./certificateRoutes.js";
import schoolReportsRoutes from "./schoolReportsRoutes.js";
const router = Router();

router.get("/health", (req, res) => {
  res.status(200).json({ success: true, message: "School ERP API is running", timestamp: new Date().toISOString() });
});

router.get("/health/ready", (req, res) => {
  const database = getDatabaseStatus();
  const workers = getBackgroundWorkerHealth();
  const ready = database === "connected" && workers.ready;
  res.status(ready ? 200 : 503).json({
    success: ready,
    status: ready ? "ready" : "not_ready",
    database,
    workers,
    timestamp: new Date().toISOString(),
  });
});

router.use("/auth", authRoutes);
router.use("/platform", platformRoutes);
router.use("/school", schoolRoutes);
router.use("/students/:studentId/guardians", studentGuardianRoutes);
router.use("/guardians", guardianRoutes);
router.use("/students", studentRoutes);
router.use("/academic-years", academicYearRoutes);
router.use("/academic-terms", academicTermRoutes);
router.use("/class-subjects", classSubjectRoutes);
router.use("/classes", schoolClassRoutes);
router.use("/sections", sectionRoutes);
router.use("/enrollments", enrollmentRoutes);
router.use("/attendance", attendanceRoutes);
router.use("/attendance/corrections", attendanceCorrectionRoutes);
router.use("/subjects", subjectRoutes);
router.use("/teacher-assignments", teacherAssignmentRoutes);
router.use("/timetable", timetableRoutes);
router.use("/academic-schedule", academicScheduleRoutes);
// Register the static inbox endpoint before mounting examination sub-routers.
router.get("/examinations/publish-approvals", authenticate, requireActiveTenant, authorizeRoles("school_admin", "principal"), listExaminationResultApprovals);
router.use("/examinations", examRoutes);
router.use("/examinations", examMarkRoutes);
router.use("/grading-scales", gradingScaleRoutes);
router.use("/portal", portalRoutes);
router.use("/announcements", announcementRoutes);
router.use("/broadcasts", broadcastRoutes);
router.use("/notifications", notificationRoutes);
// Export routes must precede the legacy messaging router, whose authentication
// middleware otherwise terminates unmatched requests before exports are reached.
router.use("/messaging", messagingExportRoutes);
router.use("/messaging", messagingRoutes);
router.use("/guardian-communications", guardianCommunicationRoutes);
router.use("/webhooks/twilio", twilioWebhookRoutes);
router.use("/homework", homeworkRoutes);
router.use("/homework", homeworkSubmissionRoutes);
router.use("/fees", feeRoutes);
router.use("/certificates", certificateRoutes);
router.use("/reports", schoolReportsRoutes);
router.use("/staff", staffRoutes);
export default router;
