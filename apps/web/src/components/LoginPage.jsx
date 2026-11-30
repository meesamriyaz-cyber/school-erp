import { useState } from "react";
import { useAuth } from "../context/authContext.js";
import { apiRequest } from "../lib/api.js";

export default function LoginPage({ workspace = "school" }) {
  const { login } = useAuth();
  const isPlatform = workspace === "platform";
  const [tenantSlug, setTenantSlug] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [resetStep, setResetStep] = useState("login");
  const [resetCode, setResetCode] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [resetMessage, setResetMessage] = useState("");

  const resetPayload = {
    email: email.trim().toLowerCase(),
    ...(!isPlatform ? { tenantSlug: tenantSlug.trim().toLowerCase() } : {}),
  };

  async function handleSubmit(event) {
    event.preventDefault();
    setError("");
    setSubmitting(true);
    try {
      await login({ tenantSlug, email, password, workspace });
    } catch (err) {
      setError(err.message || "Unable to sign in. Please try again.");
    } finally { setSubmitting(false); }
  }

  async function requestReset(event) {
    event.preventDefault();
    setError(""); setResetMessage(""); setSubmitting(true);
    try {
      const response = await apiRequest("/auth/password-reset/request", { method: "POST", body: resetPayload });
      setResetMessage(response.message || "If the account is eligible, a reset code has been sent.");
      setResetStep("complete");
    } catch (err) { setError(err.message || "Unable to request a reset code."); }
    finally { setSubmitting(false); }
  }

  async function completeReset(event) {
    event.preventDefault();
    setError(""); setResetMessage(""); setSubmitting(true);
    try {
      const response = await apiRequest("/auth/password-reset/complete", {
        method: "POST", body: { ...resetPayload, code: resetCode.trim(), newPassword },
      });
      setResetMessage(response.message || "Password reset successfully.");
      setResetStep("login"); setPassword(""); setResetCode(""); setNewPassword("");
    } catch (err) { setError(err.message || "Unable to reset password."); }
    finally { setSubmitting(false); }
  }

  return (
    <main className="auth-page">
      <section className="auth-card">
        <div className="auth-brand-mark">S</div>
        <div className="auth-brand-name">School<span>Suite</span></div>
        <p className="auth-eyebrow">{isPlatform ? "CUTTINGEDGE ENTERPRISES · PLATFORM ADMINISTRATION" : "SCHOOL MANAGEMENT PLATFORM"}</p>
        <h1>{resetStep === "login" ? "Welcome back" : resetStep === "request" ? "Reset your password" : "Choose a new password"}</h1>
        <p className="auth-description">
          {resetStep === "login"
            ? (isPlatform ? "Authorized CuttingEdge personnel only. Sign in to manage customer schools." : "Sign in to your school's workspace using your school ID.")
            : resetStep === "request"
              ? "Enter your account email. Student recovery codes are sent to the linked guardian's verified email."
              : "Enter the six-digit code sent to your recovery email."}
        </p>

        {resetStep === "login" && (
          <form className="auth-form" onSubmit={handleSubmit}>
            {!isPlatform && <>
              <label htmlFor="tenantSlug">School ID</label>
              <input id="tenantSlug" name="tenantSlug" type="text" autoComplete="organization" placeholder="e.g. green-valley-school" value={tenantSlug} onChange={event => setTenantSlug(event.target.value)} required maxLength={100} />
              <small className="auth-field-hint">Enter the school ID provided by your administrator.</small>
            </>}
            <label htmlFor="email">Email address</label>
            <input id="email" name="email" type="email" autoComplete="username" placeholder="you@school.com" value={email} onChange={event => setEmail(event.target.value)} required maxLength={254} />
            <label htmlFor="password">Password</label>
            <input id="password" name="password" type="password" autoComplete="current-password" placeholder="Enter your password" value={password} onChange={event => setPassword(event.target.value)} required />
            {error && <div className="auth-error" role="alert">{error}</div>}
            <button className="auth-submit" type="submit" disabled={submitting}>{submitting ? "Signing in…" : isPlatform ? "Sign in to Platform Administration" : "Sign in to school workspace"}</button>
            <button type="button" className="auth-link" onClick={() => { setError(""); setResetMessage(""); setResetStep("request"); }}>Forgot password?</button>
          </form>
        )}

        {resetStep === "request" && (
          <form className="auth-form" onSubmit={requestReset}>
            {!isPlatform && <>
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
        {resetMessage && <p role="status">{resetMessage}</p>}
        <p className="auth-security-note">{isPlatform
          ? "This private entry point is reserved for CuttingEdge Enterprises platform administrators."
          : "Your school data is protected by secure authentication and school-specific access controls."}</p>
      </section>
    </main>
  );
}
