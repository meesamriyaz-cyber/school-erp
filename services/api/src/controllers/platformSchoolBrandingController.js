import crypto from "node:crypto";
import mongoose from "mongoose";
import Tenant from "../models/Tenant.js";
import { withAuditTransaction, writeAuditEvent } from "../services/auditLogService.js";
import { normalizeSchoolPresentation, validateSchoolPresentation } from "../utils/schoolConfiguration.js";

const fail = (res, status, message) => res.status(status).json({ success: false, message });
const MEDIA_SLOTS = new Set(["logo", "loginHero", "campusPhoto"]);

export const createSchoolBrandingUploadSignature = async (req, res, next) => {
  try {
    const { schoolId } = req.params;
    if (!mongoose.isObjectIdOrHexString(schoolId)) return fail(res, 400, "Invalid school ID");
    if (!MEDIA_SLOTS.has(req.body?.slot)) return fail(res, 400, "Select a supported branding image slot");
    const school = await Tenant.findById(schoolId).select("_id").lean();
    if (!school) return fail(res, 404, "School not found");
    const cloudName = process.env.CLOUDINARY_CLOUD_NAME?.trim();
    const apiKey = process.env.CLOUDINARY_API_KEY?.trim();
    const apiSecret = process.env.CLOUDINARY_API_SECRET?.trim();
    if (!cloudName || !apiKey || !apiSecret) return fail(res, 503, "Cloudinary is not configured on the API server");
    const timestamp = Math.floor(Date.now() / 1000);
    const folder = `school-erp/${school._id}/branding/${req.body.slot}`;
    const publicId = `${Date.now()}-${crypto.randomUUID()}`;
    const params = { allowed_formats: "jpg,jpeg,png,webp", folder, public_id: publicId, timestamp };
    const signatureBase = Object.keys(params).sort().map((key) => `${key}=${params[key]}`).join("&");
    const signature = crypto.createHash("sha1").update(signatureBase + apiSecret).digest("hex");
    return res.status(200).json({ success: true, data: { cloudName, apiKey, timestamp, folder, publicId, signature, allowedFormats: params.allowed_formats } });
  } catch (error) { return next(error); }
};

export const updatePlatformSchoolBranding = async (req, res, next) => {
  try {
    const { schoolId } = req.params;
    if (!mongoose.isObjectIdOrHexString(schoolId)) return fail(res, 400, "Invalid school ID");
    const body = req.body;
    if (!body || typeof body !== "object" || Array.isArray(body)) return fail(res, 400, "Provide branding or login settings");
    const presentationInput = Object.prototype.hasOwnProperty.call(body, "branding") || Object.prototype.hasOwnProperty.call(body, "login") ? body : { branding: body };
    const validationError = validateSchoolPresentation(presentationInput);
    if (validationError) return fail(res, 400, validationError);
    const branding = presentationInput.branding || {};
    const mediaFields = ["logoUrl", "loginHeroUrl", "campusPhotoUrls"];
    for (const field of mediaFields) {
      if (!(field in branding)) continue;
      const urls = field === "campusPhotoUrls" ? branding[field] : branding[field] ? [branding[field]] : [];
      for (const value of urls) {
        let parsed;
        try { parsed = new URL(value); } catch { return fail(res, 400, "Branding media URL is invalid"); }
        if (parsed.protocol !== "https:" || parsed.hostname !== "res.cloudinary.com" || !parsed.pathname.includes(`/school-erp/${schoolId}/branding/`)) {
          return fail(res, 400, "Branding media must be uploaded to this school's secure media folder");
        }
      }
    }
    const update = {};
    const changedFields = [];
    for (const [section, values] of Object.entries(presentationInput)) {
      for (const [key, value] of Object.entries(values)) {
        update[`${section}.${key}`] = typeof value === "string" ? value.trim() : value;
        changedFields.push(`${section}.${key}`);
      }
    }
    if (!changedFields.length) return fail(res, 400, "Provide at least one branding or login setting");
    const updated = await withAuditTransaction(async (session) => {
      const school = await Tenant.findOneAndUpdate({ _id: schoolId }, { $set: update }, { new: true, runValidators: true, session })
        .select("_id name slug branding login").lean();
      if (!school) return null;
      await writeAuditEvent({
        actorUserId: req.auth?.userId, actorRole: req.auth?.role, targetTenantId: school._id,
        action: "SCHOOL_BRANDING_UPDATED", changedFields,
      }, { session });
      return school;
    });
    if (!updated) return fail(res, 404, "School not found");
    res.set("Cache-Control", "no-store");
    return res.status(200).json({
      success: true, message: "School branding updated",
      data: { school: { id: String(updated._id), name: updated.name, slug: updated.slug, ...normalizeSchoolPresentation(updated.branding, updated.login) } },
    });
  } catch (error) {
    if (error.name === "ValidationError") {
      const fields = Object.entries(error.errors || {}).map(([field, issue]) => ({
        field,
        message: issue?.message || "Invalid value",
      }));
      return res.status(400).json({
        success: false,
        message: fields.length
          ? fields.map((item) => `${item.field}: ${item.message}`).join("; ")
          : "One or more branding fields are invalid",
        errors: fields,
      });
    }
    return next(error);
  }
};
