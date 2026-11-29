import Tenant from "../models/Tenant.js";
import { withAuditTransaction, writeAuditEvent } from "../services/auditLogService.js";

const DEFAULT_BRANDING = {
  logoUrl: null,
  primaryColor: "#4568f5",
  secondaryColor: null,
  tagline: null,
};
const BRANDING_FIELDS = ["logoUrl", "primaryColor", "secondaryColor", "tagline"];
const HEX_COLOR = /^#[0-9a-fA-F]{6}$/;

const normalizeBranding = (branding = {}) => ({
  logoUrl: branding.logoUrl ?? null,
  primaryColor: branding.primaryColor || DEFAULT_BRANDING.primaryColor,
  secondaryColor: branding.secondaryColor ?? null,
  tagline: branding.tagline ?? null,
});

const validHttpsUrl = (value) => {
  if (value === null) return true;
  if (typeof value !== "string" || value.length > 2048) return false;
  try {
    const url = new URL(value);
    return url.protocol === "https:" && !url.username && !url.password;
  } catch {
    return false;
  }
};

export const getPublicSchoolIdentity = async (req, res, next) => {
  try {
    const slug = typeof req.params.slug === "string" ? req.params.slug.trim().toLowerCase() : "";
    if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug) || slug.length > 80) {
      return res.status(404).json({ success: false, message: "School not found" });
    }
    const tenant = await Tenant.findOne({ slug, status: "active" })
      .select("name slug branding")
      .lean();
    if (!tenant) return res.status(404).json({ success: false, message: "School not found" });
    res.set("Cache-Control", "no-store");
    return res.status(200).json({
      success: true,
      data: { school: { name: tenant.name, slug: tenant.slug, branding: normalizeBranding(tenant.branding) } },
    });
  } catch (error) {
    return next(error);
  }
};

export const updateSchoolBranding = async (req, res, next) => {
  try {
    const body = req.body;
    if (!body || typeof body !== "object" || Array.isArray(body)) {
      return res.status(400).json({ success: false, message: "Provide branding fields" });
    }
    const keys = Object.keys(body);
    if (!keys.length || keys.some((key) => !BRANDING_FIELDS.includes(key))) {
      return res.status(400).json({ success: false, message: "Only logoUrl, primaryColor, secondaryColor, and tagline may be updated" });
    }
    const update = {};
    for (const key of keys) {
      const value = body[key];
      if (key === "logoUrl") {
        if (!validHttpsUrl(value)) return res.status(400).json({ success: false, message: "Logo URL must be a valid HTTPS URL or null" });
      } else if (key === "primaryColor") {
        if (typeof value !== "string" || !HEX_COLOR.test(value)) return res.status(400).json({ success: false, message: "Primary color must be a six-digit hex color" });
      } else if (key === "secondaryColor") {
        if (value !== null && (typeof value !== "string" || !HEX_COLOR.test(value))) return res.status(400).json({ success: false, message: "Secondary color must be a six-digit hex color or null" });
      } else if (value !== null && (typeof value !== "string" || value.trim().length > 120)) {
        return res.status(400).json({ success: false, message: "Tagline must not exceed 120 characters" });
      }
      update[`branding.${key}`] = typeof value === "string" ? value.trim() : value;
    }

    const tenantId = req.tenantId;
    const updated = await withAuditTransaction(async (session) => {
      const school = await Tenant.findOneAndUpdate(
        { _id: tenantId, status: "active" },
        { $set: update },
        { new: true, runValidators: true, session },
      ).select("_id branding").lean();
      if (!school) return null;
      await writeAuditEvent({
        actorUserId: req.auth.userId,
        actorRole: req.auth.role,
        tenantId,
        targetTenantId: tenantId,
        action: "SCHOOL_BRANDING_UPDATED",
        changedFields: keys.map((key) => `branding.${key}`),
      }, { session });
      return school;
    });
    if (!updated) return res.status(409).json({ success: false, message: "School is no longer active" });
    res.set("Cache-Control", "no-store");
    return res.status(200).json({
      success: true,
      message: "School branding updated",
      data: { branding: normalizeBranding(updated.branding) },
    });
  } catch (error) {
    if (error.name === "ValidationError") return res.status(400).json({ success: false, message: "One or more branding fields are invalid" });
    return next(error);
  }
};
