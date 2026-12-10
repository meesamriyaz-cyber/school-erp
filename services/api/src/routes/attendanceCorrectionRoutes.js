import { Router } from "express";
import authenticate from "../middleware/authenticate.js";
import requireActiveTenant from "../middleware/requireActiveTenant.js";
import { authorizeRoles } from "../middleware/authorizeRoles.js";
import {
  createAttendanceCorrection, listAttendanceCorrections, getAttendanceCorrection,
  approveAttendanceCorrection, rejectAttendanceCorrection, withdrawAttendanceCorrection,
} from "../controllers/attendanceCorrectionController.js";

const router = Router();
router.use(authenticate, requireActiveTenant);
router.post("/", authorizeRoles("school_admin", "principal", "teacher"), createAttendanceCorrection);
router.get("/", authorizeRoles("school_admin", "principal", "teacher"), listAttendanceCorrections);
router.get("/:correctionId", authorizeRoles("school_admin", "principal", "teacher"), getAttendanceCorrection);
router.patch("/:correctionId/approve", authorizeRoles("school_admin", "principal"), approveAttendanceCorrection);
router.patch("/:correctionId/reject", authorizeRoles("school_admin", "principal"), rejectAttendanceCorrection);
router.patch("/:correctionId/withdraw", authorizeRoles("school_admin", "principal", "teacher"), withdrawAttendanceCorrection);
export default router;
