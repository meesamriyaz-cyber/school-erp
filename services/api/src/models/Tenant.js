import mongoose from "mongoose";

const HEX_COLOR = /^#[0-9a-fA-F]{6}$/;
const tenantSchema = new mongoose.Schema(
  {
    name: { type: String, required: [true, "School name is required"], trim: true, maxlength: 150 },
    slug: {
      type: String, required: [true, "School slug is required"], trim: true, lowercase: true, unique: true, maxlength: 80,
      match: [/^[a-z0-9]+(?:-[a-z0-9]+)*$/, "Slug must contain lowercase letters, numbers, and single hyphens"],
      validate: { validator: (value) => value !== "platform", message: "The slug platform is reserved for CuttingEdge Enterprises" },
    },
    status: { type: String, enum: ["pending", "active", "suspended", "trial_expired"], default: "pending", index: true },
    suspensionReason: { type: String, trim: true, maxlength: 500, default: null },
    subscriptionSuspendedAt: { type: Date, default: null, index: true },
    suspensionHistory: [{
      reason: { type: String, required: true, trim: true, maxlength: 500 },
      suspendedAt: { type: Date, required: true },
      suspendedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
    }],
    trialStartedAt: { type: Date, default: null },
    trialEndsAt: { type: Date, default: null, index: true },
    trialExpiredAt: { type: Date, default: null },
    trialHistory: [{
      startedAt: { type: Date, required: true },
      endsAt: { type: Date, required: true },
      startedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
    }],
    contactEmail: { type: String, trim: true, lowercase: true, default: null },
    timezone: { type: String, trim: true, default: "Asia/Kolkata" },
    branding: {
      logoUrl: { type: String, default: null, maxlength: 2048, validate: { validator: (value) => value == null || (() => { try { const url = new URL(value); return url.protocol === "https:" && !url.username && !url.password; } catch { return false; } })(), message: "Logo URL must use HTTPS" } },
      primaryColor: { type: String, default: "#4568f5", match: HEX_COLOR },
      secondaryColor: { type: String, default: null, match: HEX_COLOR },
      accentColor: { type: String, default: null, match: HEX_COLOR },
      backgroundColor: { type: String, default: null, match: HEX_COLOR },
      surfaceColor: { type: String, default: null, match: HEX_COLOR },
      textColor: { type: String, default: null, match: HEX_COLOR },
      tagline: { type: String, default: null, trim: true, maxlength: 120 },
      loginHeroUrl: { type: String, default: null, maxlength: 2048 },
      campusPhotoUrls: { type: [String], default: [], validate: [(items) => items.length <= 12, "A maximum of 12 campus photos is allowed"] },
    },
    login: {
      welcomeTitle: { type: String, default: null, trim: true, maxlength: 100 },
      welcomeMessage: { type: String, default: null, trim: true, maxlength: 240 },
      layout: { type: String, enum: ["split", "centered"], default: "split" },
      showSchoolLogo: { type: Boolean, default: true },
      showTagline: { type: Boolean, default: true },
    },
  },
  { timestamps: true, versionKey: false },
);
const Tenant = mongoose.model("Tenant", tenantSchema);
export default Tenant;
