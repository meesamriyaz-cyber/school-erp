import { useEffect, useState } from "react";
import { useAuth } from "../context/authContext.js";
import { apiRequest } from "../lib/api.js";
import "./LoginPage.css";

export default function LoginPage({ workspaceMode = "school", tenantSlug = "", onInvalidSchool }) {
  const { login } = useAuth();
  const workspace = workspaceMode;
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [resetStep, setResetStep] = useState("login");
  const [resetCode, setResetCode] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [resetMessage, setResetMessage] = useState("");
  const [schoolIdentity, setSchoolIdentity] = useState(null);
  const [schoolIdentityStatus, setSchoolIdentityStatus] = useState("idle");
  const [schoolIdentitySlug, setSchoolIdentitySlug] = useState("");

  useEffect(() => {
    const slug = typeof tenantSlug === "string" ? tenantSlug.trim().toLowerCase() : "";
    if (workspace !== "school" || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug) || slug.length > 80 || slug === "platform") {
      return undefined;
    }

    const controller = new AbortController();
    const timer = setTimeout(async () => {
      try {
        const response = await apiRequest(`/school/identity/${encodeURIComponent(slug)}`, { signal: controller.signal });
        if (!controller.signal.aborted) {
          const identity = response?.data?.school || null;
          setSchoolIdentitySlug(slug);
          if (identity?.slug === slug) {
            setSchoolIdentity(identity);
            setSchoolIdentityStatus("ready");
          } else {
            setSchoolIdentity(null);
            setSchoolIdentityStatus("not-found");
            onInvalidSchool?.();
          }
        }
      } catch (error) {
        if (!controller.signal.aborted) {
          setSchoolIdentitySlug(slug);
          setSchoolIdentity(null);
          setSchoolIdentityStatus("not-found");
          if (error?.status === 404) onInvalidSchool?.();
        }
      }
    }, 150);

    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [tenantSlug, workspace, onInvalidSchool]);

  const normalizedTenantSlug = typeof tenantSlug === "string" ? tenantSlug.trim().toLowerCase() : "";
  const validTenantSlug = /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(normalizedTenantSlug)
    && normalizedTenantSlug.length <= 80 && normalizedTenantSlug !== "platform";
  const identityMatchesSlug = workspace === "school" && validTenantSlug && schoolIdentitySlug === normalizedTenantSlug;
  const effectiveSchoolIdentity = identityMatchesSlug ? schoolIdentity : null;
  const effectiveSchoolIdentityStatus = workspace !== "school" ? "idle"
    : !validTenantSlug ? "not-found"
      : identityMatchesSlug ? schoolIdentityStatus : "loading";

  const isPlatform = workspace === "platform";
  const branding = !isPlatform ? effectiveSchoolIdentity?.branding : null;
  const brandStyle = !isPlatform ? {
    ...(branding?.primaryColor ? { "--se-primary": branding.primaryColor } : {}),
    ...(branding?.secondaryColor ? { "--se-secondary": branding.secondaryColor } : {}),
    ...(branding?.accentColor ? { "--se-accent": branding.accentColor } : {}),
    ...(branding?.backgroundColor ? { "--se-brand-background": branding.backgroundColor } : {}),
    ...(branding?.surfaceColor ? { "--se-brand-surface": branding.surfaceColor } : {}),
    ...(branding?.textColor ? { "--se-brand-text": branding.textColor } : {}),
  } : undefined;
  const loginPresentation = !isPlatform ? (effectiveSchoolIdentity?.login || {}) : {};
  const showSchoolLogo = loginPresentation.showSchoolLogo !== false;
  const showTagline = loginPresentation.showTagline !== false;
  const resetPayload = {
    email: email.trim().toLowerCase(),
    ...(workspace === "school" ? { tenantSlug: tenantSlug.trim().toLowerCase() } : {}),
  };

  async function handleSubmit(event) {
    event.preventDefault();
    setError("");
    if (workspace === "school" && effectiveSchoolIdentityStatus !== "ready") {
      setError(effectiveSchoolIdentityStatus === "loading" ? "Please wait while your school portal loads." : "This school URL is invalid or the school is not currently active.");
      return;
    }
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
    if (workspace === "school" && effectiveSchoolIdentityStatus !== "ready") {
      setError("This school URL is invalid or the school is not currently active.");
      return;
    }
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

   return (
    <main className={`auth-page auth-page--${workspace}${!isPlatform && loginPresentation.layout === "centered" ? " auth-page--centered" : ""}`} style={brandStyle}>
      <section className={`auth-card auth-card--${workspace}${!isPlatform && loginPresentation.layout === "centered" ? " auth-card--centered" : ""}`} aria-label={isPlatform ? "Platform administrator sign in" : "School sign in"}>
        <aside className="auth-visual" aria-label={isPlatform ? "Platform administration" : "School management"}>
          <div className="auth-visual-photo" aria-hidden="true" style={!isPlatform && branding?.loginHeroUrl ? { backgroundImage: `url("${branding.loginHeroUrl}")` } : undefined} />
          <div className="auth-visual-shade" aria-hidden="true" />
          <div className="auth-visual-top">
            <span className="auth-visual-symbol" aria-hidden="true">{!isPlatform && showSchoolLogo && branding?.logoUrl ? <img src={branding.logoUrl} alt="" /> : (isPlatform ? "P" : (effectiveSchoolIdentity?.name?.slice(0, 1)?.toUpperCase() || "S"))}</span>
            <span className="auth-visual-brand">{isPlatform ? "CUTTINGEDGE ENTERPRISES" : "SCHOOL COMMUNITY"}</span>
          </div>
          <div className="auth-visual-copy">
            <span className="auth-visual-kicker">{isPlatform ? "PLATFORM OPERATIONS" : "LEARNING • GROWTH • POSSIBILITY"}</span>
            <h2>{isPlatform ? "One clear view of every school." : (loginPresentation.welcomeTitle || "A brighter day starts with a connected school.")}</h2>
            <p>{isPlatform
              ? "A secure workspace for the people who keep the platform running."
              : (loginPresentation.welcomeMessage || "Bringing students, educators and families together—every day.")}</p>
          </div>
          <div className="auth-visual-footer">
            <span className="auth-visual-caption">{isPlatform ? "SECURE PLATFORM ADMINISTRATION" : "A PLACE TO LEARN. A COMMUNITY TO GROW."}</span>
          </div>
        </aside>

        <div className="auth-panel">
          <div className="auth-panel-heading">
            <div className="auth-brand-lockup">
              <span className="auth-brand-mark">{branding?.logoUrl && !isPlatform && showSchoolLogo
                ? <img src={branding.logoUrl} alt="" />
                : (isPlatform ? "P" : (effectiveSchoolIdentity?.name?.slice(0, 1)?.toUpperCase() || "S"))}</span>
              <span className="auth-brand-name">{isPlatform ? <>CuttingEdge <span>Enterprises</span></> : (effectiveSchoolIdentity?.name || "School portal")}</span>
            </div>
            {(isPlatform || showTagline) && <span className="auth-eyebrow">{isPlatform ? "PLATFORM CONTROL" : (branding?.tagline || "SCHOOL MANAGEMENT PLATFORM")}</span>}
          </div>

          <div className="auth-form-heading">
            <h1>{resetStep === "login" ? (isPlatform ? "Platform administrator sign in" : loginPresentation.layout === "centered" ? (loginPresentation.welcomeTitle || "Welcome back") : "Welcome back") : resetStep === "request" ? "Reset your password" : "Choose a new password"}</h1>
            <p>{resetStep === "login"
              ? (isPlatform ? "Authorized access for the team operating the SchoolSuite platform." : loginPresentation.layout === "centered" ? (loginPresentation.welcomeMessage || "Sign in with your school account to continue.") : "Sign in with your school account to continue.")
              : resetStep === "request"
                ? "Enter your account email. Student recovery codes are sent to the linked guardian's verified email."
                : "Enter the six-digit code sent to your recovery email."}</p>
          </div>

          {resetStep === "login" && (
            <form className="auth-form" onSubmit={handleSubmit}>
              {workspace === "school" && effectiveSchoolIdentityStatus === "loading" && <p className="auth-field-hint" role="status">Loading {tenantSlug} school portal…</p>}
              {workspace === "school" && effectiveSchoolIdentityStatus === "not-found" && <div className="auth-error" role="alert">This school URL is invalid or the school is not currently active.</div>}
              <label htmlFor="email">Email address</label>
              <input id="email" name="email" type="email" autoComplete="username" placeholder={isPlatform ? "admin@cuttingedge-enterprises.com" : "you@school.com"} value={email} onChange={event => setEmail(event.target.value)} required maxLength={254} />
              <label htmlFor="password">Password</label>
              <input id="password" name="password" type="password" autoComplete="current-password" placeholder="Enter your password" value={password} onChange={event => setPassword(event.target.value)} required />
              {error && <div className="auth-error" role="alert">{error}</div>}
              <button className="auth-submit" type="submit" disabled={submitting || (workspace === "school" && effectiveSchoolIdentityStatus !== "ready")}>{submitting ? "Signing in…" : isPlatform ? "Access platform control" : "Sign in to school"}</button>
              <button type="button" className="auth-link" onClick={() => { setError(""); setResetMessage(""); setResetStep("request"); }}>Forgot password?</button>
            </form>
          )}

          {resetStep === "request" && (
            <form className="auth-form" onSubmit={requestReset}>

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
          <div className="auth-panel-footer"><span>{isPlatform ? "CUTTINGEDGE ENTERPRISES" : (effectiveSchoolIdentity?.name || "SCHOOL PORTAL").toUpperCase()}</span><span>SECURE ACCESS · {isPlatform ? "PROPRIETARY PLATFORM" : "SCHOOL"}</span></div>
        </div>
      </section>
    </main>
  );
}
