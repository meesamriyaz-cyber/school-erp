import { useEffect, useMemo, useState } from "react";
import { apiRequest } from "../lib/api.js";
import "./SchoolDashboard.css";

const number = (value) => Number(value || 0).toLocaleString("en-IN");
const money = (value) => `₹${Number(value || 0).toLocaleString("en-IN", { maximumFractionDigits: 0 })}`;

function StatCard({ label, value, note, icon, tone }) {
  return <article className="school-dashboard-stat">
    <span className={`school-dashboard-stat-icon ${tone}`} aria-hidden="true">{icon}</span>
    <span className="school-dashboard-stat-label">{label}</span>
    <strong>{value}</strong>
    <small>{note}</small>
  </article>;
}

export default function SchoolDashboard({ accessToken, academicYearId, onNavigate, role = "school_admin" }) {
  const [result, setResult] = useState(null);
  const [retryCount, setRetryCount] = useState(0);
  const scopeKey = `${accessToken || "anonymous"}:${academicYearId || "active"}`;
  const requestKey = `${scopeKey}:${retryCount}`;
  const loading = result?.key !== requestKey;
  const report = result?.scopeKey === scopeKey ? result.data : null;
  const error = result?.key === requestKey ? result.error || "" : "";

  useEffect(() => {
    if (!accessToken) return undefined;
    const controller = new AbortController();
    const query = academicYearId ? `?academicYearId=${encodeURIComponent(academicYearId)}` : "";
    apiRequest(`/reports/dashboard${query}`, { accessToken, signal: controller.signal })
      .then((response) => {
        if (!controller.signal.aborted) setResult({ key: requestKey, scopeKey, data: response?.data || null, error: "" });
      })
      .catch((requestError) => {
        if (!controller.signal.aborted && requestError.name !== "AbortError") {
          setResult({ key: requestKey, scopeKey, data: null, error: requestError.message || "Unable to load school analytics." });
        }
      });
    return () => controller.abort();
  }, [accessToken, academicYearId, retryCount, requestKey, scopeKey]);

  const trendMax = useMemo(() => Math.max(1, ...(report?.attendance?.trend || []).map((item) => item.marked || 0)), [report]);
  const trend = report?.attendance?.trend || [];
  const latestResult = report?.examinations?.latestResult;

  if (loading && !report) return <section className="school-dashboard-state" aria-live="polite">Loading institutional analytics…</section>;
  if (error && !report) return <section className="school-dashboard-state school-dashboard-error" role="alert">
    <p>{error}</p><button type="button" onClick={() => setRetryCount((count) => count + 1)}>Retry</button>
  </section>;

  return <section className={`school-dashboard ${role === "principal" ? "school-dashboard--principal" : "school-dashboard--admin"}`} aria-label={role === "principal" ? "Principal leadership overview" : "School administration overview"} aria-busy={loading}>
    {error && <p className="school-dashboard-inline-error" role="alert">{error}</p>}
    <div className="school-dashboard-heading">
      <div><span className="school-dashboard-eyebrow">{role === "principal" ? "LEADERSHIP OVERVIEW" : "SCHOOL OPERATIONS"}</span><h2>{role === "principal" ? "Institutional performance" : "School at a glance"}</h2>
        <p>{role === "principal" ? "A strategic view of attendance, academic outcomes and institutional progress." : "A live operational snapshot of enrolment, attendance, staffing and collections."}</p>
      </div>
      <div className="school-dashboard-heading-actions"><span className="school-dashboard-live"><i /> Data snapshot</span><button className="school-dashboard-action" type="button" aria-label="Refresh dashboard" disabled={loading} onClick={() => setRetryCount((count) => count + 1)}>{loading ? "Refreshing…" : "↻ Refresh"}</button></div>
    </div>

    <section className="school-dashboard-pulse" aria-label="Today's school pulse">
      <div className="school-dashboard-pulse-main">
        <span className="school-dashboard-pulse-kicker">TODAY'S SCHOOL PULSE</span>
        <div className="school-dashboard-pulse-rate">{report?.attendance?.today?.percentage == null ? "—" : String(report.attendance.today.percentage) + "%"}</div>
        <div className="school-dashboard-pulse-caption">Attendance rate</div>
        <div className="school-dashboard-pulse-breakdown">
          <span><i className="legend-present" />Present <strong>{number(report?.attendance?.today?.present)}</strong></span>
          <span><i className="legend-late" />Late <strong>{number(report?.attendance?.today?.late)}</strong></span>
          <span><i className="legend-absent" />Absent <strong>{number(report?.attendance?.today?.absent)}</strong></span>
        </div>
      </div>
      <div className="school-dashboard-pulse-finance">
        <span>NET FEE COLLECTION</span>
        <strong>{money(report?.fees?.net)}</strong>
        <small>{money(report?.fees?.outstanding)} outstanding</small>
      </div>
    </section>

    <section className={`school-dashboard-stats school-dashboard-kpi-grid ${role === "principal" ? "school-dashboard-stats--leadership" : "school-dashboard-stats--operations"}`} aria-label="School key performance indicators">
      <StatCard label="Active students" value={number(report?.students?.active)} note={number(report?.students?.total) + " student records"} icon="♙" tone="blue" />
      <StatCard label="Teaching staff" value={number(report?.staff?.teaching)} note={number(report?.staff?.totalActive) + " active staff members"} icon="♧" tone="violet" />
      <StatCard label="Active enrollments" value={number(report?.enrollments?.active)} note={number(report?.enrollments?.completed) + " completed · " + number(report?.enrollments?.total) + " recorded"} icon="▣" tone="green" />
      {role === "school_admin" && <StatCard label="Fees outstanding" value={money(report?.fees?.outstanding)} note={money(report?.fees?.net) + " net collections"} icon="₹" tone="amber" />}
    </section>

    {role === "school_admin" && (
      <section className="school-dashboard-quick-actions" aria-label="School operations shortcuts">
        <div className="school-dashboard-quick-actions-heading">
          <div><span className="school-dashboard-eyebrow">QUICK ACCESS</span><h3>School operations</h3><p>Go directly to the areas that keep your school running.</p></div>
        </div>
        <div className="school-dashboard-quick-actions-grid">
          <button type="button" onClick={() => onNavigate?.("Students")}><span className="school-dashboard-quick-icon is-blue">♙</span><span><strong>Students</strong><small>Manage student records</small></span><b aria-hidden="true">→</b></button>
          <button type="button" onClick={() => onNavigate?.("Attendance")}><span className="school-dashboard-quick-icon is-green">✓</span><span><strong>Attendance</strong><small>Daily attendance register</small></span><b aria-hidden="true">→</b></button>
          <button type="button" onClick={() => onNavigate?.("Fees & Payments")}><span className="school-dashboard-quick-icon is-amber">₹</span><span><strong>Fees & payments</strong><small>Collections and balances</small></span><b aria-hidden="true">→</b></button>
          <button type="button" onClick={() => onNavigate?.("Teachers & Staff")}><span className="school-dashboard-quick-icon is-violet">♧</span><span><strong>Teachers & staff</strong><small>Manage school personnel</small></span><b aria-hidden="true">→</b></button>
          <button type="button" onClick={() => onNavigate?.("Timetable")}><span className="school-dashboard-quick-icon is-indigo">▦</span><span><strong>Timetable</strong><small>Class schedules</small></span><b aria-hidden="true">→</b></button>
          <button type="button" onClick={() => onNavigate?.("Announcements")}><span className="school-dashboard-quick-icon is-rose">✉</span><span><strong>Announcements</strong><small>School-wide updates</small></span><b aria-hidden="true">→</b></button>
          <button type="button" onClick={() => onNavigate?.("Guardians")}><span className="school-dashboard-quick-icon is-blue">♧</span><span><strong>Guardians</strong><small>Family and contact records</small></span><b aria-hidden="true">→</b></button>
          <button type="button" onClick={() => onNavigate?.("Enrollments")}><span className="school-dashboard-quick-icon is-green">▣</span><span><strong>Enrollments</strong><small>Class placements and status</small></span><b aria-hidden="true">→</b></button>
          <button type="button" onClick={() => onNavigate?.("Examinations")}><span className="school-dashboard-quick-icon is-indigo">▤</span><span><strong>Examinations</strong><small>Assessment administration</small></span><b aria-hidden="true">→</b></button>
          <button type="button" onClick={() => onNavigate?.("Academic Years")}><span className="school-dashboard-quick-icon is-violet">▦</span><span><strong>Academic setup</strong><small>Years, classes and subjects</small></span><b aria-hidden="true">→</b></button>
          {role === "school_admin" && <button type="button" onClick={() => onNavigate?.("User Management")}><span className="school-dashboard-quick-icon is-rose">♙</span><span><strong>User management</strong><small>Accounts and school access</small></span><b aria-hidden="true">→</b></button>}
        </div>
      </section>
    )}

    <div className="school-dashboard-panels">
      <article className="school-dashboard-panel">
        <header><div><h3>Attendance trend</h3><p>Monthly marked attendance records</p></div><button type="button" onClick={() => onNavigate?.("Attendance Reports")}>View reports →</button></header>
        {trend.length ? <div className="school-dashboard-chart" role="img" aria-label="Monthly attendance record trend">
          {trend.map((item) => <div className="school-dashboard-bar-group" key={item.month}>
            <div className="school-dashboard-bar-track"><span style={{ height: `${Math.max(4, (item.marked / trendMax) * 100)}%` }} title={`${item.marked} records`} /></div>
            <strong>{number(item.marked)}</strong><small>{new Date(`${item.month}-01T00:00:00Z`).toLocaleDateString("en", { month: "short", timeZone: "UTC" })}</small>
          </div>)}
        </div> : <p className="school-dashboard-empty">No attendance records are available for the recent months.</p>}
      </article>

      <article className="school-dashboard-panel">
        <header><div><h3>Academic performance</h3><p>Most recently published examination</p></div><button type="button" onClick={() => onNavigate?.("Examinations")}>Examinations →</button></header>
        {latestResult ? <>
          <div className="school-dashboard-result-name">{latestResult.name}</div>
          <div className="school-dashboard-result-metrics">
            <div><strong>{latestResult.averagePercentage == null ? "—" : `${latestResult.averagePercentage}%`}</strong><span>Class average</span></div>
            <div><strong>{latestResult.passRate == null ? "—" : `${latestResult.passRate}%`}</strong><span>Pass rate</span></div>
            <div><strong>{number(latestResult.students)}</strong><span>Students</span></div>
          </div>
          <p className="school-dashboard-result-footnote">{number(latestResult.passed)} passed · {number(latestResult.failed)} failed</p>
        </> : <p className="school-dashboard-empty">No published examination results are available for this academic year.</p>}
      </article>
    </div>

    <div className="school-dashboard-footer">
      <span>Updated {report?.generatedAt ? new Date(report.generatedAt).toLocaleString() : "—"}</span>
      <span>{number(report?.examinations?.published)} published examinations</span>
    </div>
  </section>;
}
