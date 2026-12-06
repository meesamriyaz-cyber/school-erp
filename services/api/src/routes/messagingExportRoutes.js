import { Router } from "express";
import authenticate from "../middleware/authenticate.js";
import requireActiveTenant from "../middleware/requireActiveTenant.js";
import { authorizeRoles } from "../middleware/authorizeRoles.js";
import {
  requestMessagingExport, listMessagingExports, downloadMessagingExport,
} from "../controllers/messagingExportController.js";

const router = Router();
const roles = ["school_admin", "principal", "teacher", "accountant", "librarian", "transport_manager", "student", "parent"];
router.use(authenticate, requireActiveTenant, authorizeRoles(...roles));
// Unified workspace export endpoints. The frontend API_ROOT includes /unified.
router.get("/unified/conversations/:conversationId/exports", listMessagingExports);
router.post("/unified/conversations/:conversationId/exports", requestMessagingExport);
router.get("/unified/conversations/:conversationId/exports/:exportId/download", downloadMessagingExport);

// Preserve the legacy export URLs for older clients during the API cutover.
router.get("/conversations/:conversationId/exports", listMessagingExports);
router.post("/conversations/:conversationId/exports", requestMessagingExport);
router.get("/conversations/:conversationId/exports/:exportId/download", downloadMessagingExport);
export default router;
