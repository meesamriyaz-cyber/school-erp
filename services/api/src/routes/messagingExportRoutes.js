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
router.get("/conversations/:conversationId/exports", listMessagingExports);
router.post("/conversations/:conversationId/exports", requestMessagingExport);
router.get("/conversations/:conversationId/exports/:exportId/download", downloadMessagingExport);
export default router;
