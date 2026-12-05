import { Router } from "express";
import authenticate from "../middleware/authenticate.js";
import requireActiveTenant from "../middleware/requireActiveTenant.js";
import { authorizeRoles } from "../middleware/authorizeRoles.js";
import { listNotificationDelivery } from "../controllers/notificationController.js";
import { getNotificationDeliveryOperations, retryFailedNotification } from "../controllers/notificationOperationsController.js";

const router = Router();
router.use(authenticate, requireActiveTenant);
router.get("/operations", authorizeRoles("school_admin", "principal"), getNotificationDeliveryOperations);
router.post("/:notificationId/retry", authorizeRoles("school_admin", "principal"), retryFailedNotification);
router.get("/", authorizeRoles("school_admin", "principal"), listNotificationDelivery);
export default router;
