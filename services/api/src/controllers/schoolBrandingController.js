import Tenant from "../models/Tenant.js";
import { withAuditTransaction, writeAuditEvent } from "../services/auditLogService.js";
import { normalizeSchoolPresentation, validateSchoolPresentation } from "../utils/schoolConfiguration.js";

export const getPublicSchoolIdentity = async (req, res, next) => {
  try {
    const slug = typeof req.params.slug === "string" ? req.params.slug.trim().toLowerCase() : "";
    if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug) || slug.length > 80) {
      return res.status(404).json({ success: false, message: "School not found" });
    }
    const tenant = await Tenant.findOne({ slug, status: "active" }).select("name slug branding login").lean();
    if (!tenant) return res.status(404).json({ success: false, message: "School not found" });
    res.set("Cache-Control", "no-store");
    return res.status(200).json({
      success: true,
      data: { school: { name: tenant.name, slug: tenant.slug, ...normalizeSchoolPresentation(tenant.branding, tenant.login) } },
    });
  } catch (error) { return next(error); }
};

export const updateSchoolBranding = async (req, res, next) => {
  try {
    const body = req.body;
    if (!body || typeof body !== "object" || Array.isArray(body)) {
      return res.status(400).json({ success: false, message: "Provide branding or login settings" });
    }
    const hasBranding = Object.prototype.hasOwnProperty.call(body, "branding");
    const hasLogin = Object.prototype.hasOwnProperty.call(body, "login");
    const isLegacyPayload = !hasBranding && !hasLogin;
    const presentationInput = isLegacyPayload ? { branding: body } : body;
    const validationError = validateSchoolPresentation(presentationInput);
    if (validationError) return res.status(400).json({ success: false, message: validationError });

    const update = {};
    const changedFields = [];
    for (const [section, values] of Object.entries(presentationInput)) {
      for (const [key, value] of Object.entries(values)) {
        update[`${section}.${key}`] = typeof value === "string" ? value.trim() : value;
        changedFields.push(`${section}.${key}`);
      }
    }
    if (!changedFields.length) return res.status(400).json({ success: false, message: "Provide at least one presentation setting" });

    const tenantId = req.tenantId;
    const updated = await withAuditTransaction(async (session) => {
      const school = await Tenant.findOneAndUpdate(
        { _id: tenantId, status: "active" },
        { $set: update },
        { new: true, runValidators: true, session },
      ).select("_id branding login").lean();
      if (!school) return null;
      await writeAuditEvent({
        actorUserId: req.auth.userId, actorRole: req.auth.role, tenantId, targetTenantId: tenantId,
        action: "SCHOOL_BRANDING_UPDATED", changedFields,
      }, { session });
      return school;
    });
    if (!updated) return res.status(409).json({ success: false, message: "School is no longer active" });
    res.set("Cache-Control", "no-store");
    return res.status(200).json({
      success: true, message: "School presentation updated",
      data: normalizeSchoolPresentation(updated.branding, updated.login),
    });
  } catch (error) {
    if (error.name === "ValidationError") return res.status(400).json({ success: false, message: "One or more presentation fields are invalid" });
    return next(error);
  }
};
