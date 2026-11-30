import { createHash } from "node:crypto";
import { rateLimit } from "express-rate-limit";

const LOGIN_WINDOW_MS = 15 * 60 * 1000;
const ACCOUNT_ATTEMPT_LIMIT = 10;
const IP_ATTEMPT_LIMIT = 100;

const normalize = (value) =>
  typeof value === "string" ? value.trim().toLowerCase() : "";

const createAccountKey = (req) => {
  const tenantSlug = normalize(req.body?.tenantSlug);
  const email = normalize(req.body?.email);
  const workspace = tenantSlug ? `school:${tenantSlug}` : "platform";
  return createHash("sha256")
    .update(`${workspace}\u0000${email}`)
    .digest("hex");
};

export function createLoginRateLimiters({
  windowMs = LOGIN_WINDOW_MS,
  accountLimit = ACCOUNT_ATTEMPT_LIMIT,
  ipLimit = IP_ATTEMPT_LIMIT,
} = {}) {
  const ipLimiter = rateLimit({
    windowMs,
    limit: ipLimit,
    standardHeaders: true,
    legacyHeaders: false,
    message: {
      success: false,
      message: "Too many login requests from this network. Please try again later.",
    },
  });

  const accountLimiter = rateLimit({
    windowMs,
    limit: accountLimit,
    standardHeaders: false,
    legacyHeaders: false,
    keyGenerator: createAccountKey,
    // This limiter intentionally keys by workspace + account, while the
    // separate IP limiter independently protects against distributed keys.
    validate: { keyGeneratorIpFallback: false },
    skipSuccessfulRequests: true,
    message: {
      success: false,
      message: "Too many failed login attempts for this account. Please try again later.",
    },
  });

  return { ipLimiter, accountLimiter };
}

const { ipLimiter, accountLimiter } = createLoginRateLimiters();

export { ipLimiter as loginIpLimiter, accountLimiter as loginAccountLimiter };
