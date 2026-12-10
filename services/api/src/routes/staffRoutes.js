import { Router } from "express";
import authenticate from "../middleware/authenticate.js";
import requireActiveTenant from "../middleware/requireActiveTenant.js";
import { authorizeRoles } from "../middleware/authorizeRoles.js";
import { createStaff, getStaff, listLinkableStaffUsers, listStaff, listStaffHistory, updateStaff, updateStaffStatus } from "../controllers/staffController.js";

const router = Router();
router.use(authenticate, requireActiveTenant);
router.get("/", authorizeRoles("school_admin", "principal"), listStaff);
router.get("/linkable-users", authorizeRoles("school_admin"), listLinkableStaffUsers);
router.post("/", authorizeRoles("school_admin"), createStaff);
router.get("/:staffId/history", authorizeRoles("school_admin", "principal"), listStaffHistory);
router.get("/:staffId", authorizeRoles("school_admin", "principal"), getStaff);
router.patch("/:staffId", authorizeRoles("school_admin"), updateStaff);
router.patch("/:staffId/status", authorizeRoles("school_admin"), updateStaffStatus);
export default router;
