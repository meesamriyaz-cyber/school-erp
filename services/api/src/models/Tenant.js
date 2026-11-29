
import mongoose from "mongoose";

const tenantSchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: [true, "School name is required"],
      trim: true,
      maxlength: 150,
    },

    slug: {
      type: String,
      required: [true, "School slug is required"],
      trim: true,
      lowercase: true,
      unique: true,
      maxlength: 80,
      
    match: [
    /^[a-z0-9]+(?:-[a-z0-9]+)*$/,
    "Slug must contain lowercase letters, numbers, and single hyphens",
    ],

    },

    status: {
      type: String,
      enum: ["pending", "active", "suspended", "trial_expired"],
      default: "pending",
      index: true,
    },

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

    contactEmail: {
      type: String,
      trim: true,
      lowercase: true,
      default: null,
    },

    timezone: {
      type: String,
      trim: true,
      default: "Asia/Kolkata",
    },

    branding: {
      logoUrl: { type: String, default: null, maxlength: 2048, validate: { validator: (value) => value == null || (() => { try { const url = new URL(value); return url.protocol === "https:" && !url.username && !url.password; } catch { return false; } })(), message: "Logo URL must use HTTPS" } },
      primaryColor: { type: String, default: "#4568f5", match: /^#[0-9a-fA-F]{6}$/ },
      secondaryColor: { type: String, default: null, match: /^#[0-9a-fA-F]{6}$/ },
      tagline: { type: String, default: null, trim: true, maxlength: 120 },
    },
  },
  {
    timestamps: true,
    versionKey: false,
  }
);

const Tenant = mongoose.model("Tenant", tenantSchema);

export default Tenant;
