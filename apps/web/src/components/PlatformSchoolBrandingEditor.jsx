import { useMemo, useState } from "react";
import { apiRequest } from "../lib/api.js";
import "./PlatformSchoolBrandingEditor.css";

const DEFAULT_BRANDING = {
  logoUrl: null,
  loginHeroUrl: null,
  campusPhotoUrls: [],
  primaryColor: "#4568f5",
  secondaryColor: null,
  accentColor: null,
  backgroundColor: null,
  surfaceColor: null,
  textColor: null,
  tagline: null,
};
const DEFAULT_LOGIN = {
  welcomeTitle: null,
  welcomeMessage: null,
  layout: "split",
  showSchoolLogo: true,
  showTagline: true,
};
const COLOR_FIELDS = [
  ["primaryColor", "Primary"],
  ["secondaryColor", "Secondary"],
  ["accentColor", "Accent"],
  ["backgroundColor", "Background"],
  ["surfaceColor", "Surface"],
  ["textColor", "Text"],
];

export default function PlatformSchoolBrandingEditor({ schoolId, school, accessToken, onUpdated }) {
  const source = school?.branding || {};
  const [branding, setBranding] = useState(() => ({ ...DEFAULT_BRANDING, ...source, campusPhotoUrls: Array.isArray(source.campusPhotoUrls) ? source.campusPhotoUrls : [] }));
  const [login, setLogin] = useState(() => ({ ...DEFAULT_LOGIN, ...(school?.login || {}) }));
  const [saving, setSaving] = useState(false);
  const [uploadingSlot, setUploadingSlot] = useState("");
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");



  const previewStyle = useMemo(() => ({
    "--brand-preview-primary": branding.primaryColor || DEFAULT_BRANDING.primaryColor,
    "--brand-preview-background": branding.backgroundColor || "#f3f6fc",
    "--brand-preview-surface": branding.surfaceColor || "#ffffff",
    "--brand-preview-text": branding.textColor || "#25324a",
    "--brand-preview-accent": branding.accentColor || branding.secondaryColor || "#e8edff",
  }), [branding]);

  const setBrandField = (key, value) => setBranding((current) => ({ ...current, [key]: value }));
  const isGreenValley = school?.slug === "green-valley" || String(school?.name || "").trim().toLowerCase() === "green valley school";
  const applyGreenValleyPalette = () => {
    setBranding((current) => ({
      ...current,
      primaryColor: "#075333",
      secondaryColor: "#0D7046",
      accentColor: "#D6A83F",
      backgroundColor: "#F7F5E9",
      surfaceColor: "#FFFFFF",
      textColor: "#202D27",
    }));
    setMessage("Green Valley's recommended institutional palette is applied in this editor. Save branding to publish it.");
    setError("");
  };

  const setLoginField = (key, value) => setLogin((current) => ({ ...current, [key]: value }));

  async function uploadImage(slot, file) {
    if (!file) return;
    setError("");
    setMessage("");
    if (!["image/jpeg", "image/png", "image/webp"].includes(file.type)) {
      setError("Choose a JPG, PNG or WebP image.");
      return;
    }
    if (file.size > 8 * 1024 * 1024) {
      setError("Each image must be 8 MB or smaller.");
      return;
    }
    if (slot === "campusPhoto" && branding.campusPhotoUrls.length >= 12) {
      setError("A school can have up to 12 campus photos.");
      return;
    }
    setUploadingSlot(slot);
    try {
      const signatureResponse = await apiRequest(`/platform/schools/${encodeURIComponent(schoolId)}/branding/upload-signature`, {
        method: "POST", accessToken, body: { slot },
      });
      const signed = signatureResponse?.data;
      if (!signed?.cloudName || !signed?.apiKey || !signed?.signature || !signed?.folder || !signed?.publicId || !signed?.timestamp) {
        throw new Error("The server returned incomplete image-upload credentials.");
      }
      const form = new FormData();
      form.append("file", file);
      form.append("api_key", signed.apiKey);
      form.append("timestamp", String(signed.timestamp));
      form.append("folder", signed.folder);
      form.append("public_id", signed.publicId);
      form.append("allowed_formats", signed.allowedFormats || "jpg,jpeg,png,webp");
      form.append("signature", signed.signature);
      const response = await fetch(`https://api.cloudinary.com/v1_1/${encodeURIComponent(signed.cloudName)}/image/upload`, {
        method: "POST", body: form,
      });
      let result = null;
      try { result = await response.json(); } catch { /* handled below */ }
      if (!response.ok || !result?.secure_url) {
        throw new Error(result?.error?.message || "The image could not be uploaded.");
      }
      if (slot === "logo") setBrandField("logoUrl", result.secure_url);
      if (slot === "loginHero") setBrandField("loginHeroUrl", result.secure_url);
      if (slot === "campusPhoto") setBranding((current) => ({ ...current, campusPhotoUrls: [...current.campusPhotoUrls, result.secure_url] }));
      setMessage("Image uploaded. Save branding to publish it for this school.");
    } catch (uploadError) {
      setError(uploadError.message || "Unable to upload this image.");
    } finally {
      setUploadingSlot("");
    }
  }

  async function saveBranding(event) {
    event.preventDefault();
    if (saving || uploadingSlot) return;
    setSaving(true);
    setError("");
    setMessage("");
    try {
      const response = await apiRequest(`/platform/schools/${encodeURIComponent(schoolId)}/branding`, {
        method: "PATCH", accessToken, body: { branding, login },
      });
      const updatedSchool = response?.data?.school;
      if (!updatedSchool) throw new Error("The server did not return the updated school branding.");
      onUpdated?.(updatedSchool);
      setMessage("School branding and login appearance saved.");
    } catch (saveError) {
      setError(saveError.message || "Unable to save school branding.");
    } finally {
      setSaving(false);
    }
  }

  if (!schoolId) return null;

  return (
    <section className="platform-branding-editor" aria-label="Branding and appearance">
      <div className="platform-branding-heading">
        <div><span className="platform-branding-kicker">SCHOOL EXPERIENCE</span><h3>Branding &amp; Appearance</h3><p>Set the identity, colours and login experience shown across this school's portal.</p></div>
        <span className="platform-branding-scope">School-wide settings</span>
      </div>

      <form onSubmit={saveBranding}>
        <div className="platform-branding-grid">
          <section className="platform-branding-panel">
            <div className="platform-branding-panel-heading"><div><h4>School identity</h4><p>Logo and public-facing school details</p></div></div>
            <label className="platform-branding-field">School tagline<input maxLength={120} value={branding.tagline || ""} onChange={(event) => setBrandField("tagline", event.target.value || null)} placeholder="A short statement that represents the school" /></label>
            <div className="platform-branding-upload-row">
              <div className="platform-branding-image-preview">{branding.logoUrl ? <img src={branding.logoUrl} alt="School logo preview" /> : <span>LOGO</span>}</div>
              <div className="platform-branding-upload-copy"><strong>School logo</strong><small>Square or landscape · JPG, PNG or WebP · up to 8 MB</small><label className="platform-branding-file-button">{uploadingSlot === "logo" ? "Uploading…" : "Upload logo"}<input type="file" accept="image/jpeg,image/png,image/webp" disabled={Boolean(uploadingSlot)} onChange={(event) => { void uploadImage("logo", event.target.files?.[0]); event.target.value = ""; }} /></label>{branding.logoUrl && <button type="button" className="platform-branding-text-button" onClick={() => setBrandField("logoUrl", null)}>Remove logo</button>}</div>
            </div>
          </section>

          <section className="platform-branding-panel">
            <div className="platform-branding-panel-heading"><div><h4>Brand colours</h4><p>Used by school login and branded workspaces</p></div>{isGreenValley && <button type="button" className="platform-branding-preset-button" onClick={applyGreenValleyPalette}>Apply Green Valley palette</button>}</div>
            <div className="platform-branding-colours">
              {COLOR_FIELDS.map(([key, label]) => <label className="platform-branding-color-field" key={key}><span>{label}</span><input type="color" value={branding[key] || (key === "primaryColor" ? DEFAULT_BRANDING.primaryColor : "#ffffff")} onChange={(event) => setBrandField(key, event.target.value)} /><code>{branding[key] || "Default"}</code>{key !== "primaryColor" && branding[key] && <button type="button" onClick={() => setBrandField(key, null)} aria-label={`Reset ${label.toLowerCase()} colour`}>Reset</button>}</label>)}
            </div>
          </section>

          <section className="platform-branding-panel">
            <div className="platform-branding-panel-heading"><div><h4>Login experience</h4><p>Welcome message and page composition</p></div></div>
            <label className="platform-branding-field">Welcome title<input maxLength={100} value={login.welcomeTitle || ""} onChange={(event) => setLoginField("welcomeTitle", event.target.value || null)} placeholder="Welcome to our school" /></label>
            <label className="platform-branding-field">Welcome message<textarea maxLength={240} rows={3} value={login.welcomeMessage || ""} onChange={(event) => setLoginField("welcomeMessage", event.target.value || null)} placeholder="A short welcome for students, families and staff" /></label>
            <label className="platform-branding-field">Login layout<select value={login.layout || "split"} onChange={(event) => setLoginField("layout", event.target.value)}><option value="split">Split layout with image</option><option value="centered">Centered login</option></select></label>
            <div className="platform-branding-toggles"><label><input type="checkbox" checked={login.showSchoolLogo !== false} onChange={(event) => setLoginField("showSchoolLogo", event.target.checked)} /> Show school logo</label><label><input type="checkbox" checked={login.showTagline !== false} onChange={(event) => setLoginField("showTagline", event.target.checked)} /> Show tagline</label></div>
          </section>

          <section className="platform-branding-panel">
            <div className="platform-branding-panel-heading"><div><h4>Login photography</h4><p>Use a school campus image on the welcome panel</p></div></div>
            <div className="platform-branding-hero-preview">{branding.loginHeroUrl ? <img src={branding.loginHeroUrl} alt="Login hero preview" /> : <span>No login image selected</span>}</div>
            <div className="platform-branding-inline-actions"><label className="platform-branding-file-button">{uploadingSlot === "loginHero" ? "Uploading…" : "Upload login image"}<input type="file" accept="image/jpeg,image/png,image/webp" disabled={Boolean(uploadingSlot)} onChange={(event) => { void uploadImage("loginHero", event.target.files?.[0]); event.target.value = ""; }} /></label>{branding.loginHeroUrl && <button type="button" className="platform-branding-text-button" onClick={() => setBrandField("loginHeroUrl", null)}>Remove image</button>}</div>
            <div className="platform-branding-gallery-heading"><strong>Campus gallery</strong><span>{branding.campusPhotoUrls.length}/12 images</span></div>
            <div className="platform-branding-gallery">{branding.campusPhotoUrls.map((url, index) => <div className="platform-branding-gallery-item" key={url}><img src={url} alt={`Campus photo ${index + 1}`} /><button type="button" onClick={() => setBranding((current) => ({ ...current, campusPhotoUrls: current.campusPhotoUrls.filter((item) => item !== url) }))} aria-label={`Remove campus photo ${index + 1}`}>×</button></div>)}</div>
            <label className={`platform-branding-file-button ${branding.campusPhotoUrls.length >= 12 ? "is-disabled" : ""}`}>{uploadingSlot === "campusPhoto" ? "Uploading…" : "Add campus photo"}<input type="file" accept="image/jpeg,image/png,image/webp" disabled={Boolean(uploadingSlot) || branding.campusPhotoUrls.length >= 12} onChange={(event) => { void uploadImage("campusPhoto", event.target.files?.[0]); event.target.value = ""; }} /></label>
          </section>
        </div>

        <section className="platform-branding-live-preview" style={previewStyle}>
          <div className="platform-branding-live-copy"><span>LIVE PREVIEW</span><strong>{school?.name || "Your school"}</strong><small>{login.welcomeTitle || "Welcome to your school portal"}</small><p>{login.welcomeMessage || "A connected school community for learning, growth and possibility."}</p></div>
          <div className="platform-branding-preview-card">{branding.logoUrl && login.showSchoolLogo !== false ? <img src={branding.logoUrl} alt="" /> : <span className="platform-branding-preview-mark">{(school?.name || "S").slice(0, 1).toUpperCase()}</span>}<strong>{school?.name || "School portal"}</strong>{login.showTagline !== false && branding.tagline && <small>{branding.tagline}</small>}<div className="platform-branding-preview-input">Email address</div><div className="platform-branding-preview-input">Password</div><span className="platform-branding-preview-submit">Sign in</span></div>
        </section>
        {error && <div className="platform-branding-feedback is-error" role="alert">{error}</div>}
        {message && <div className="platform-branding-feedback is-success" role="status">{message}</div>}
        <div className="platform-branding-actions"><small>Changes are saved to this school only. The platform administrator appearance is not affected.</small><button type="submit" className="platform-primary-button" disabled={saving || Boolean(uploadingSlot)}>{saving ? "Saving…" : "Save branding & appearance"}</button></div>
      </form>
    </section>
  );
}
