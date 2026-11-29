
import { Router } from "express";

import authenticate from "../middleware/authenticate.js";
import requireActiveTenant from "../middleware/requireActiveTenant.js";
import requireTrustedOrigin from "../middleware/requireTrustedOrigin.js";
import { authorizeRoles } from "../middleware/authorizeRoles.js";
import { createUser, getUserDetails, listUsers, updateUser, updateUserRole, updateUserStatus } from "../controllers/userManagementController.js";
import { listAuditLogs } from "../controllers/auditLogController.js";
import { getPublicSchoolIdentity, updateSchoolBranding } from "../controllers/schoolBrandingController.js";
import { normalizeSchoolPresentation } from "../utils/schoolConfiguration.js";

const router = Router();

router.get("/identity/:slug", getPublicSchoolIdentity);
router.patch("/branding", requireTrustedOrigin, authenticate, requireActiveTenant, authorizeRoles("school_admin"), updateSchoolBranding);

router.get("/audit-logs", requireTrustedOrigin, authenticate, requireActiveTenant, authorizeRoles("school_admin"), listAuditLogs);

router.get("/users", requireTrustedOrigin, authenticate, requireActiveTenant, authorizeRoles("school_admin"), listUsers);
router.post("/users", requireTrustedOrigin, authenticate, requireActiveTenant, authorizeRoles("school_admin"), createUser);
router.get("/users/:userId", requireTrustedOrigin, authenticate, requireActiveTenant, authorizeRoles("school_admin"), getUserDetails);
router.patch("/users/:userId", requireTrustedOrigin, authenticate, requireActiveTenant, authorizeRoles("school_admin"), updateUser);
router.patch("/users/:userId/status", requireTrustedOrigin, authenticate, requireActiveTenant, authorizeRoles("school_admin"), updateUserStatus);
router.patch("/users/:userId/role", requireTrustedOrigin, authenticate, requireActiveTenant, authorizeRoles("school_admin"), updateUserRole);

router.get(
  "/context",
  authenticate,
  requireActiveTenant,
  (req, res) => {
    res.status(200).json({
      success: true,
      data: {
        tenantId: req.tenantId,
        school: {
          name: req.tenant.name,
          slug: req.tenant.slug,
          timezone: req.tenant.timezone,
          branding: {
            logoUrl: req.tenant.branding?.logoUrl ?? null,
            primaryColor: req.tenant.branding?.primaryColor || "#4568f5",
            secondaryColor: req.tenant.branding?.secondaryColor ?? null,
            tagline: req.tenant.branding?.tagline ?? null,
          },
        },
      },
    });
  }
);

export default router;
