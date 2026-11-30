import env from "../config/env.js";

const trustedOrigins = new Set([env.webUrl, env.platformWebUrl]);
if (env.nodeEnv !== "production") {
  trustedOrigins.add("http://localhost:5173");
  trustedOrigins.add("http://localhost:5174");
}

const requireTrustedOrigin = (req, res, next) => {
  const origin = req.get("origin");
  const hasRefreshCookie = Boolean(
    req.cookies?.school_erp_refresh || req.cookies?.school_erp_platform_refresh
  );

  if (origin && !trustedOrigins.has(origin)) {
    return res.status(403).json({ success: false, message: "Request origin is not permitted" });
  }
  if (!origin && hasRefreshCookie) {
    return res.status(403).json({ success: false, message: "Request origin is required" });
  }

  const isNativeMobileClient =
    req.get("x-client-type") === "mobile" || req.body?.clientType === "mobile";
  if (!origin && !isNativeMobileClient) {
    return res.status(403).json({ success: false, message: "Request origin is required" });
  }
  return next();
};

export default requireTrustedOrigin;
