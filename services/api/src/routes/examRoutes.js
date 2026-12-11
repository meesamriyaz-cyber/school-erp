import { Router } from "express";
import authenticate from "../middleware/authenticate.js";
import requireActiveTenant from "../middleware/requireActiveTenant.js";
import { authorizeRoles } from "../middleware/authorizeRoles.js";
import {
  listExaminations, getExamination, createExamination,
  updateExaminationStatus, addExaminationSubject,
} from "../controllers/examController.js";
import { getExaminationResults } from "../controllers/examResultController.js";
import {
  requestExaminationResultApproval, decideExaminationResultApproval,
  getExaminationResultApproval, listExaminationResultApprovals,
} from "../controllers/examinationResultApprovalController.js";

const router = Router();
router.use(authenticate, requireActiveTenant);
router.get("/", authorizeRoles("school_admin", "principal", "teacher"), listExaminations);
router.get("/publish-approvals", authorizeRoles("school_admin", "principal"), listExaminationResultApprovals);
router.get("/:examinationId", authorizeRoles("school_admin", "principal", "teacher"), getExamination);
router.get("/:examinationId/results", authorizeRoles("school_admin", "principal"), getExaminationResults);
router.get("/:examinationId/publish-approval", authorizeRoles("school_admin", "principal"), getExaminationResultApproval);
router.post("/", authorizeRoles("school_admin"), createExamination);
router.post("/:examinationId/publish", authorizeRoles("school_admin"), requestExaminationResultApproval);
router.post("/:examinationId/publish/approve", authorizeRoles("principal"), (req, res, next) => {
  req.params.decision = "approved";
  return decideExaminationResultApproval(req, res, next);
});
router.post("/:examinationId/publish/reject", authorizeRoles("principal"), (req, res, next) => {
  req.params.decision = "rejected";
  return decideExaminationResultApproval(req, res, next);
});
router.patch("/:examinationId/status", authorizeRoles("school_admin"), updateExaminationStatus);
router.post("/:examinationId/subjects", authorizeRoles("school_admin"), addExaminationSubject);
export default router;
