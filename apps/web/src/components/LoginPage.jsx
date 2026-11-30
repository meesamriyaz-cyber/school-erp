import { useEffect, useState } from "react";
import { useAuth } from "../context/authContext.js";
import { apiRequest } from "../lib/api.js";
import "./LoginPage.css";

export default function LoginPage({ workspaceMode = "school", onWorkspaceChange }) {
  const { login } = useAuth();
  const [workspace, setWorkspace] = useState(workspaceMode);
  const [tenantSlug, setTenantSlug] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [resetStep, setResetStep] = useState("login");
  const [resetCode, setResetCode] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [resetMessage, setResetMessage] = useState("");
  const [schoolIdentity, setSchoolIdentity] = useState(null);

  useEffect(() => {
    const slug = tenantSlug.trim().toLowerCase();
    if (workspace !== "school" || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug) || slug.length > 80) {
      setSchoolIdentity(null);
      return undefined;
    }

    const controller = new AbortController();
    const timer = setTimeout(async () => {
      try {
        const response = await apiRequest(`/school/identity/${encodeURIComponent(slug)}`, { signal: controller.signal });
        if (!controller.signal.aborted) setSchoolIdentity(response?.data?.school || null);
      } catch {
        if (!controller.signal.aborted) setSchoolIdentity(null);
      }
    }, 300);

    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [tenantSlug, workspace]);

  const isPlatform = workspace === "platform";
  const branding = !isPlatform ? schoolIdentity?.branding : null;
  const brandStyle = branding?.primaryColor ? { "--se-primary": branding.primaryColor } : undefined;
  const resetPayload = {
    email: email.trim().toLowerCase(),
    ...(workspace === "school" ? { tenantSlug: tenantSlug.trim().toLowerCase() } : {}),
  };

  async function handleSubmit(event) {
    event.preventDefault();
    setError("");
    setSubmitting(true);
    try {
      await login({ tenantSlug, email, password, workspace });
    } catch (err) {
      setError(err.message || "Unable to sign in. Please try again.");
    } finally {
      setSubmitting(false);
    }
  }

  async function requestReset(event) {
    event.preventDefault();
    setError("");
    setResetMessage("");
    setSubmitting(true);
    try {
      const response = await apiRequest("/auth/password-reset/request", { method: "POST", body: resetPayload });
      setResetMessage(response.message || "If the account is eligible, a reset code has been sent.");
      setResetStep("complete");
    } catch (err) {
      setError(err.message || "Unable to request a reset code.");
    } finally {
      setSubmitting(false);
    }
  }

  async function completeReset(event) {
    event.preventDefault();
    setError("");
    setResetMessage("");
    setSubmitting(true);
    try {
      const response = await apiRequest("/auth/password-reset/complete", {
        method: "POST",
        body: { ...resetPayload, code: resetCode.trim(), newPassword },
      });
      setResetMessage(response.message || "Password reset successfully.");
      setResetStep("login");
      setPassword("");
      setResetCode("");
      setNewPassword("");
    } catch (err) {
      setError(err.message || "Unable to reset password.");
    } finally {
      setSubmitting(false);
    }
  }

  function changeWorkspace(nextWorkspace) {
    setWorkspace(nextWorkspace);
    setError("");
    onWorkspaceChange?.(nextWorkspace);
  }

  return (
    <main className={`auth-page auth-page--${workspace}`} style={brandStyle}>
      <section className={`auth-card auth-card--${workspace}`} aria-label={isPlatform ? "Platform administrator sign in" : "School sign in"}>
        <aside className="auth-visual" aria-label={isPlatform ? "Platform administration" : "School management"}>
          <div className="auth-visual-top">
            <span className="auth-visual-symbol" aria-hidden="true">{isPlatform ? "P" : (schoolIdentity?.name?.slice(0, 1)?.toUpperCase() || "S")}</span>
            <span className="auth-visual-brand">{isPlatform ? "PLATFORM CONTROL" : "SCHOOL MANAGEMENT"}</span>
          </div>
          <div className="auth-visual-copy">
            <span className="auth-visual-kicker">{isPlatform ? "CENTRAL OPERATIONS" : "CONNECTED LEARNING"}</span>
            <h2>{isPlatform ? "One platform. Every school. Complete oversight." : "One connected workspace for your school. Manage people, academics and daily operations with confidence."}</h2>
            <p>{isPlatform
              ? "Manage institutions, subscriptions, access and platform operations from one secure control centre."
              : "Bring your school community, academic operations and everyday administration together."}</p>
          </div>
          <div className="auth-visual-footer">
            <span className="auth-visual-orbit auth-visual-orbit--one" />
            <span className="auth-visual-orbit auth-visual-orbit--two" />
            <span className="auth-visual-caption">{isPlatform ? "PLATFORM ADMINISTRATION" : "SCHOOL MANAGEMENT WORKSPACE"}</span>
          </div>
        </aside>

        <div className="auth-panel">
          <div className="auth-panel-heading">
            <div className="auth-brand-lockup">
              <span className="auth-brand-mark">{branding?.logoUrl && !isPlatform
                ? <img src={branding.logoUrl} alt="" />
                : (isPlatform ? "P" : (schoolIdentity?.name?.slice(0, 1)?.toUpperCase() || "S"))}</span>
              <span className="auth-brand-name">{isPlatform ? <>Payam <span>Control</span></> : (schoolIdentity?.name || "Payam Education")}</span>
            </div>
            <span className="auth-eyebrow">{branding?.tagline || (isPlatform ? "PLATFORM CONTROL" : "SCHOOL MANAGEMENT PLATFORM")}</span>
          </div>

          <div className="auth-form-heading">
            <h1>{resetStep === "login" ? (isPlatform ? "Platform administrator sign in" : "Welcome back") : resetStep === "request" ? "Reset your password" : "Choose a new password"}</h1>
            <p>{resetStep === "login"
              ? (isPlatform ? "Sign in with your authorized platform administrator account." : "Choose your workspace, then sign in with your account.")
              : resetStep === "request"
                ? "Enter your account email. Student recovery codes are sent to the linked guardian's verified email."
                : "Enter the six-digit code sent to your recovery email."}</p>
          </div>

          {resetStep === "login" && (
            <div className="workspace-choice" role="group" aria-label="Choose workspace">
              <button type="button" className={workspace === "school" ? "workspace-choice-active" : ""} aria-pressed={workspace === "school"} onClick={() => changeWorkspace("school")}>School login</button>
              <button type="button" className={workspace === "platform" ? "workspace-choice-active" : ""} aria-pressed={workspace === "platform"} onClick={() => changeWorkspace("platform")}>Platform Admin</button>
            </div>
          )}

          {resetStep === "login" && (
            <form className="auth-form" onSubmit={handleSubmit}>
              {workspace === "school" && <>
                <label htmlFor="tenantSlug">School ID</label>
                <input id="tenantSlug" name="tenantSlug" type="text" autoComplete="organization" placeholder="e.g. green-valley-school" value={tenantSlug} onChange={event => setTenantSlug(event.target.value)} required maxLength={100} />
                <small className="auth-field-hint">Use the school ID provided by your administrator.</small>
              </>}
              <label htmlFor="email">Email address</label>
              <input id="email" name="email" type="email" autoComplete="username" placeholder={isPlatform ? "admin@payameducation.com" : "you@school.com"} value={email} onChange={event => setEmail(event.target.value)} required maxLength={254} />
              <label htmlFor="password">Password</label>
              <input id="password" name="password" type="password" autoComplete="current-password" placeholder="Enter your password" value={password} onChange={event => setPassword(event.target.value)} required />
              {error && <div className="auth-error" role="alert">{error}</div>}
              <button className="auth-submit" type="submit" disabled={submitting}>{submitting ? "Signing in…" : isPlatform ? "Access platform control" : "Sign in to school"}</button>
              <button type="button" className="auth-link" onClick={() => { setError(""); setResetMessage(""); setResetStep("request"); }}>Forgot password?</button>
            </form>
          )}

          {resetStep === "request" && (
            <form className="auth-form" onSubmit={requestReset}>
              {workspace === "school" && <>
                <label htmlFor="resetTenantSlug">School ID</label>
                <input id="resetTenantSlug" value={tenantSlug} onChange={event => setTenantSlug(event.target.value)} required maxLength={100} />
              </>}
              <label htmlFor="resetEmail">Account email</label>
              <input id="resetEmail" type="email" value={email} onChange={event => setEmail(event.target.value)} required maxLength={254} />
              {error && <div className="auth-error" role="alert">{error}</div>}
              <button className="auth-submit" type="submit" disabled={submitting}>{submitting ? "Sending code…" : "Send reset code"}</button>
              <button type="button" className="auth-link" onClick={() => setResetStep("login")}>Back to sign in</button>
            </form>
          )}

          {resetStep === "complete" && (
            <form className="auth-form" onSubmit={completeReset}>
              <label htmlFor="resetCode">Six-digit email code</label>
              <input id="resetCode" inputMode="numeric" autoComplete="one-time-code" value={resetCode} onChange={event => setResetCode(event.target.value.replace(/\D/g, "").slice(0, 6))} required minLength={6} maxLength={6} />
              <label htmlFor="newPassword">New password</label>
              <input id="newPassword" type="password" autoComplete="new-password" value={newPassword} onChange={event => setNewPassword(event.target.value)} required />
              {error && <div className="auth-error" role="alert">{error}</div>}
              <button className="auth-submit" type="submit" disabled={submitting}>{submitting ? "Updating password…" : "Reset password"}</button>
              <button type="button" className="auth-link" onClick={() => setResetStep("request")}>Send another code</button>
              <button type="button" className="auth-link" onClick={() => setResetStep("login")}>Back to sign in</button>
            </form>
          )}
          {resetMessage && <p className="auth-status" role="status">{resetMessage}</p>}
          <p className="auth-security-note">{isPlatform
            ? "Restricted to authorized platform administrator accounts. All access is verified server-side."
            : "Your school data remains isolated and protected by school-specific access controls."}</p>
          <div className="auth-panel-footer"><span>PAYAM EDUCATION</span><span>SECURE ACCESS · {isPlatform ? "PLATFORM" : "SCHOOL"}</span></div>
        </div>
      </section>
    </main>
  );
}
