
import { Router } from "express";
import { rateLimit } from "express-rate-limit";
import { loginIpLimiter, loginAccountLimiter } from "../middleware/loginRateLimit.js";
import requireTrustedOrigin from "../middleware/requireTrustedOrigin.js";
import {
  login,
  refresh,
  logout,
  changePassword,
} from "../controllers/authController.js";
import { requestPasswordReset, completePasswordReset } from "../controllers/passwordResetController.js";
import authenticate from "../middleware/authenticate.js";
const router = Router();

const refreshLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 30,
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    success: false,
    message: "Too many refresh requests. Please try again later.",
  },
});

const passwordChangeLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 10 ,
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    success: false,
    message: "Too many password-change attempts. Please try again later.",
  },
});


router.post(
  "/login",
  requireTrustedOrigin,
  loginIpLimiter,
  loginAccountLimiter,
  login
);

router.post(
  "/refresh",
  refreshLimiter,
  requireTrustedOrigin,
  refresh
);

router.post(
  "/logout",
  refreshLimiter,
  requireTrustedOrigin,
  logout
);

const passwordResetLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 5,
  standardHeaders: true,
  legacyHeaders: false,
  message: { success: false, message: "Too many password reset attempts. Please try again later." },
});

router.post("/password-reset/request", passwordResetLimiter, requireTrustedOrigin, requestPasswordReset);
router.post("/password-reset/complete", passwordResetLimiter, requireTrustedOrigin, completePasswordReset);

router.post(
  "/change-password",
  passwordChangeLimiter,
  requireTrustedOrigin,
  authenticate,
  changePassword
);

export default router;
