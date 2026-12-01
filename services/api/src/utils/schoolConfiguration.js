const HEX_COLOR = /^#[0-9a-fA-F]{6}$/;
const BRANDING_FIELDS = ["logoUrl", "loginHeroUrl", "campusPhotoUrls", "primaryColor", "secondaryColor", "accentColor", "backgroundColor", "surfaceColor", "textColor", "tagline"];
const LOGIN_FIELDS = ["welcomeTitle", "welcomeMessage", "layout", "showSchoolLogo", "showTagline"];

export const DEFAULT_BRANDING = Object.freeze({
  logoUrl: null, loginHeroUrl: null, campusPhotoUrls: [], primaryColor: "#4568f5", secondaryColor: null, accentColor: null,
  backgroundColor: null, surfaceColor: null, textColor: null, tagline: null,
});
export const DEFAULT_LOGIN = Object.freeze({
  welcomeTitle: null, welcomeMessage: null, layout: "split", showSchoolLogo: true, showTagline: true,
});

const isRecord = (value) => value !== null && typeof value === "object" && !Array.isArray(value);
const validHttpsUrl = (value) => {
  if (value === null) return true;
  if (typeof value !== "string" || value.length > 2048) return false;
  try { const url = new URL(value); return url.protocol === "https:" && !url.username && !url.password; }
  catch { return false; }
};

export function validateSchoolPresentation({ branding, login } = {}) {
  if (branding !== undefined && !isRecord(branding)) return "Branding must be an object";
  if (login !== undefined && !isRecord(login)) return "Login settings must be an object";
  if (branding && Object.keys(branding).some((key) => !BRANDING_FIELDS.includes(key))) return "Branding contains an unsupported field";
  if (login && Object.keys(login).some((key) => !LOGIN_FIELDS.includes(key))) return "Login settings contain an unsupported field";
  for (const [key, value] of Object.entries(branding || {})) {
    if (["logoUrl", "loginHeroUrl"].includes(key) && !validHttpsUrl(value)) return `${key} must be a valid HTTPS URL or null`;
    if (key === "campusPhotoUrls" && (!Array.isArray(value) || value.length > 12 || value.some((url) => !validHttpsUrl(url)))) return "Campus photos must contain at most 12 valid HTTPS image URLs";
    if (["primaryColor", "secondaryColor", "accentColor", "backgroundColor", "surfaceColor", "textColor"].includes(key)) {
      if (value !== null && (typeof value !== "string" || !HEX_COLOR.test(value))) return `${key} must be a six-digit hex color or null`;
      if (key === "primaryColor" && typeof value !== "string") return "Primary color must be a six-digit hex color";
    }
    if (key === "tagline" && value !== null && (typeof value !== "string" || value.trim().length > 120)) return "Tagline must not exceed 120 characters";
  }
  for (const [key, value] of Object.entries(login || {})) {
    if (["welcomeTitle", "welcomeMessage"].includes(key)) {
      const max = key === "welcomeTitle" ? 100 : 240;
      if (value !== null && (typeof value !== "string" || value.trim().length > max)) return `${key} must not exceed ${max} characters`;
    }
    if (key === "layout" && !["split", "centered"].includes(value)) return "Login layout must be split or centered";
    if (["showSchoolLogo", "showTagline"].includes(key) && typeof value !== "boolean") return `${key} must be a boolean`;
  }
  return null;
}

export function normalizeSchoolPresentation(branding = {}, login = {}) {
  return {
    branding: Object.fromEntries(Object.keys(DEFAULT_BRANDING).map((key) => [key, branding?.[key] ?? DEFAULT_BRANDING[key]])),
    login: Object.fromEntries(Object.keys(DEFAULT_LOGIN).map((key) => [key, login?.[key] ?? DEFAULT_LOGIN[key]])),
  };
}
