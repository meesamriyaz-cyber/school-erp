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
  const [approvalQueue, setApprovalQueue] = useState(() => ({ items: [], loading: role === "principal", error: "" }));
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

  useEffect(() => {
    if (role !== "principal" || !accessToken) return undefined;
    const controller = new AbortController();
    apiRequest("/examinations/publish-approvals", { accessToken, signal: controller.signal })
      .then((response) => {
        if (!controller.signal.aborted) {
          if (!response?.success || !Array.isArray(response.data)) throw new Error("Unable to load pending publication decisions.");
          setApprovalQueue({ items: response.data, loading: false, error: "" });
        }
      })
      .catch((requestError) => {
        if (!controller.signal.aborted && requestError.name !== "AbortError") {
          setApprovalQueue((current) => ({ ...current, loading: false, error: requestError.message || "Unable to load pending decisions." }));
        }
      });
    return () => controller.abort();
  }, [role, accessToken]);

  const trendMax = useMemo(() => Math.max(1, ...(report?.attendance?.trend || []).map((item) => item.marked || 0)), [report]);
  const trend = report?.attendance?.trend || [];
  const latestResult = report?.examinations?.latestResult;
  const attendanceToday = report?.attendance?.today;
  const hasAttendanceSnapshot = attendanceToday?.marked != null;
  const hasAttendanceRecords = hasAttendanceSnapshot && Number(attendanceToday.marked) > 0;
  const attendanceRate = !hasAttendanceRecords ? "Not recorded" : attendanceToday.percentage == null ? "Unavailable" : `${attendanceToday.percentage}%`;
  const attendanceCount = hasAttendanceSnapshot ? number(attendanceToday.marked) : "—";
  const analytics = report?.analytics || {};
  const performanceTrend = analytics.performanceTrend || [];
  const feeTrend = analytics.feeTrend || [];
  const enrollmentTrend = analytics.enrollmentTrend || [];
  const attendanceRisk = analytics.attendanceRisk || {};
  const attendanceStudents = attendanceRisk.students || [];
  const academicSupport = analytics.academicSupport || {};
  const academicSupportStudents = academicSupport.students || [];
  const classPerformance = analytics.classPerformance || [];
  const subjectPerformance = analytics.subjectPerformance || [];
  const leadershipInsights = analytics.leadershipInsights || [];
  const forecasts = analytics.forecasts || {};
  const dataCoverage = analytics.dataCoverage || {};
  const readinessItems = [
    { key: "academic", title: "Academic records", data: dataCoverage.academic, metrics: dataCoverage.academic ? [[ "Published exams", dataCoverage.academic.publishedExaminations ], [ "Marks recorded", dataCoverage.academic.marksRecorded ], [ "Subjects scheduled", dataCoverage.academic.examSubjects ]] : [] },
    { key: "attendance", title: "Attendance coverage", data: dataCoverage.attendance, metrics: dataCoverage.attendance ? [[ "Active enrollments", dataCoverage.attendance.activeEnrollments ], [ "Records · 30 days", dataCoverage.attendance.attendanceRecordsLast30Days ], [ "Students meeting 5-day minimum", dataCoverage.attendance.studentsMeetingFiveDayMinimum ], [ "Coverage", dataCoverage.attendance.coveragePercentage == null ? "—" : `${dataCoverage.attendance.coveragePercentage}%` ]] : [] },
    { key: "finance", title: "Finance records", data: dataCoverage.finance, metrics: dataCoverage.finance ? [[ "Invoices", dataCoverage.finance.invoices ], [ "Payments · 6 months", dataCoverage.finance.paymentsLastSixMonths ], [ "Payments · current month", dataCoverage.finance.paymentsCurrentMonth ], [ "Reconciliation", dataCoverage.finance.reconciliation === "matched" ? "Matched" : dataCoverage.finance.reconciliation === "attention_required" ? "Review" : "—" ]] : [] },
    { key: "enrollment", title: "Enrollment activity", data: dataCoverage.enrollment, metrics: dataCoverage.enrollment ? [[ "Active enrollments", dataCoverage.enrollment.activeEnrollments ], [ "New · 6 months", dataCoverage.enrollment.newEnrollmentsLastSixMonths ], [ "Forecast minimum", dataCoverage.enrollment.minimumForRunRate ]] : [] },
  ];
  const performanceMax = Math.max(1, ...performanceTrend.map((item) => item.averagePercentage || 0));
  const feeMax = Math.max(1, ...feeTrend.map((item) => item.net || 0));

  if (loading && !report) return <section className="school-dashboard-state" aria-live="polite">Loading institutional analytics…</section>;
  if (error && !report) return <section className="school-dashboard-state school-dashboard-error" role="alert">
    <p>{error}</p><button type="button" onClick={() => setRetryCount((count) => count + 1)}>Retry</button>
  </section>;

  return <section className={`school-dashboard ${role === "principal" ? "school-dashboard--principal" : "school-dashboard--admin"}`} aria-label={role === "principal" ? "Principal leadership overview" : "School administration overview"} aria-busy={loading}>
    {error && <p className="school-dashboard-inline-error" role="alert">{error}</p>}
    <div className="school-dashboard-heading">
      <div><span className="school-dashboard-eyebrow">{role === "principal" ? "LEADERSHIP OVERVIEW" : "SCHOOL OPERATIONS"}</span><h2>{role === "principal" ? "Institutional performance" : "School at a glance"}</h2>
        <p>{role === "principal" ? "A strategic view of attendance, academic outcomes and institutional progress." : "A focused operational snapshot. Use the main navigation to open and manage each module."}</p>
      </div>
      <div className="school-dashboard-heading-actions"><span className="school-dashboard-live"><i /> Data snapshot</span><button className="school-dashboard-action" type="button" aria-label="Refresh dashboard" disabled={loading} onClick={() => setRetryCount((count) => count + 1)}>{loading ? "Refreshing…" : "↻ Refresh"}</button></div>
    </div>

    <section className={`school-dashboard-pulse ${role === "principal" ? "school-dashboard-pulse--leadership" : "school-dashboard-pulse--operations"}`} aria-label={role === "principal" ? "Institutional attendance" : "Today's attendance operations"}>
      <div className="school-dashboard-pulse-main">
        <span className="school-dashboard-pulse-kicker">TODAY'S SCHOOL PULSE</span>
        <div className="school-dashboard-pulse-rate">{attendanceRate}</div>
        <div className="school-dashboard-pulse-caption">{hasAttendanceRecords ? "Attendance rate" : "No attendance activity has been submitted today"}</div>
        <div className="school-dashboard-pulse-breakdown">
          <span><i className="legend-present" />Present <strong>{!hasAttendanceRecords || attendanceToday?.present == null ? "—" : number(attendanceToday.present)}</strong></span>
          <span><i className="legend-late" />Late <strong>{!hasAttendanceRecords || attendanceToday?.late == null ? "—" : number(attendanceToday.late)}</strong></span>
          <span><i className="legend-absent" />Absent <strong>{!hasAttendanceRecords || attendanceToday?.absent == null ? "—" : number(attendanceToday.absent)}</strong></span>
        </div>
      </div>
      <div className="school-dashboard-pulse-aside">
        <span>{role === "principal" ? "SCHOOL-WIDE COVERAGE" : "ATTENDANCE REGISTER"}</span>
        <strong>{attendanceCount}</strong>
        <small>{hasAttendanceRecords ? (role === "principal" ? "attendance records captured today" : "records marked today") : "No attendance records captured today"}</small>
        <button type="button" onClick={() => onNavigate?.(role === "principal" ? "Attendance Reports" : "Attendance")}>{role === "principal" ? "Review attendance reports" : "Open daily attendance"} →</button>
      </div>
    </section>

    <section className={`school-dashboard-stats school-dashboard-kpi-grid ${role === "principal" ? "school-dashboard-stats--leadership" : "school-dashboard-stats--operations"}`} aria-label="School key performance indicators">
      <StatCard label="Active students" value={number(report?.students?.active)} note={number(report?.students?.total) + " student records"} icon="♙" tone="blue" />
      <StatCard label="Teaching staff" value={number(report?.staff?.teaching)} note={number(report?.staff?.totalActive) + " active staff members"} icon="♧" tone="violet" />
      <StatCard label="Active enrollments" value={number(report?.enrollments?.active)} note={number(report?.enrollments?.completed) + " completed · " + number(report?.enrollments?.total) + " recorded"} icon="▣" tone="green" />
      {role === "school_admin" && <StatCard label="Fees outstanding" value={money(report?.fees?.outstanding)} note="Current academic year balance" icon="₹" tone="amber" />}
    </section>

    <div className={`school-dashboard-panels ${role === "principal" ? "school-dashboard-panels--leadership" : "school-dashboard-panels--operations"}`}>
      {role === "school_admin" ? <>
        <article className="school-dashboard-panel school-dashboard-panel--attendance">
          <header><div><h3>Attendance activity</h3><p>Monthly marked attendance records</p></div><button type="button" onClick={() => onNavigate?.("Attendance Reports")}>Attendance reports →</button></header>
          {trend.length ? <><div className="school-dashboard-chart" role="img" aria-label="Monthly attendance record trend">
            {trend.map((item) => <div className="school-dashboard-bar-group" key={item.month}>
              <div className="school-dashboard-bar-track"><span style={{ height: `${Math.max(4, (item.marked / trendMax) * 100)}%` }} title={`${item.marked} records`} /></div>
              <strong>{number(item.marked)}</strong><small>{new Date(`${item.month}-01T00:00:00Z`).toLocaleDateString("en", { month: "short", timeZone: "UTC" })}</small>
            </div>)}
          </div>{trend.length === 1 && <p className="school-dashboard-chart-note">Only one month of attendance data is available so far.</p>}</> : <p className="school-dashboard-empty">No attendance records are available for the recent months.</p>}        </article>
        <article className="school-dashboard-panel school-dashboard-panel--finance">
          <header><div><h3>Payment activity</h3><p>Current academic year</p></div><button type="button" onClick={() => onNavigate?.("Fees & Payments")}>Open finance →</button></header>
          <div className="school-dashboard-finance-total"><span>Net collections</span><strong>{money(report?.fees?.net)}</strong></div>
          <div className="school-dashboard-finance-row"><span>Payments posted</span><strong>{number(report?.fees?.postedCount ?? report?.fees?.posted)}</strong></div>
          <div className="school-dashboard-finance-row"><span>Payments reversed</span><strong>{number(report?.fees?.reversedCount ?? report?.fees?.reversed)}</strong></div>
        </article>
      </> : <>
        <article className="school-dashboard-panel school-dashboard-panel--decisions">
          <header>
            <div><h3>Leadership decision queue</h3><p>Completed examination results awaiting your decision</p></div>
            <button type="button" onClick={() => onNavigate?.("Result Approvals")}>Review approvals →</button>
          </header>
          {approvalQueue.loading ? <p className="school-dashboard-empty">Loading pending decisions…</p> :
            approvalQueue.error ? <p className="school-dashboard-empty">{approvalQueue.error} <button type="button" onClick={() => onNavigate?.("Result Approvals")}>Open approvals</button></p> :
            approvalQueue.items.length === 0 ? <div className="school-dashboard-decision-empty"><span aria-hidden="true">✓</span><div><strong>No pending publication decisions</strong><p>New requests from School Admin will appear here for your review.</p></div></div> :
            <div className="school-dashboard-decision-list">{approvalQueue.items.slice(0, 4).map((item) => <div className="school-dashboard-decision-row" key={item._id}>
              <div><strong>{item.examinationName || "Examination results"}</strong><span>Requested by {[item.requestedBy?.firstName, item.requestedBy?.lastName].filter(Boolean).join(" ") || "School Admin"}</span></div>
              <time>{item.createdAt ? new Date(item.createdAt).toLocaleDateString() : "Recently"}</time>
            </div>)}</div>}
        </article>
        <article className="school-dashboard-panel school-dashboard-panel--performance">
          <header><div><h3>Academic performance</h3><p>Most recently published examination</p></div><button type="button" onClick={() => onNavigate?.("Examinations")}>Examinations →</button></header>
          {latestResult ? <>
            <div className="school-dashboard-result-name">{latestResult.name}</div>
            <div className="school-dashboard-result-metrics">
              <div><strong>{latestResult.averagePercentage == null ? "—" : `${latestResult.averagePercentage}%`}</strong><span>Class average</span></div>
              <div><strong>{latestResult.passRate == null ? "—" : `${latestResult.passRate}%`}</strong><span>Pass rate</span></div>
              <div><strong>{number(latestResult.students)}</strong><span>Students</span></div>
            </div>
            <p className="school-dashboard-result-footnote">{number(latestResult.passed)} passed · {number(latestResult.failed)} failed</p>
          </> : <div className="school-dashboard-academic-empty"><span aria-hidden="true">—</span><div><strong>No published results yet</strong><p>Published examination performance will appear here once results are approved and released.</p></div><button type="button" onClick={() => onNavigate?.("Result Approvals")}>View approval queue →</button></div>}
        </article>
        <article className="school-dashboard-panel school-dashboard-panel--attendance">
          <header><div><h3>Attendance trend</h3><p>Monthly school-wide attendance records</p></div><button type="button" onClick={() => onNavigate?.("Attendance Reports")}>Review reports →</button></header>
          {trend.length > 1 ? <div className="school-dashboard-chart" role="img" aria-label="Monthly attendance record trend">
            {trend.map((item) => <div className="school-dashboard-bar-group" key={item.month}>
              <div className="school-dashboard-bar-track"><span style={{ height: `${Math.max(4, (item.marked / trendMax) * 100)}%` }} title={`${item.marked} records`} /></div>
              <strong>{number(item.marked)}</strong><small>{new Date(`${item.month}-01T00:00:00Z`).toLocaleDateString("en", { month: "short", timeZone: "UTC" })}</small>
            </div>)}
          </div> : trend.length === 1 ? <div className="school-dashboard-single-period">
            <span className="school-dashboard-single-period-label">Recorded in {new Date(`${trend[0].month}-01T00:00:00Z`).toLocaleDateString("en", { month: "long", year: "numeric", timeZone: "UTC" })}</span>
            <strong>{number(trend[0].marked)}</strong><span>attendance records</span>
            <p>A trend will appear as more months are recorded.</p>
          </div> : <div className="school-dashboard-no-trend"><strong>No attendance history yet</strong><p>Monthly attendance activity will appear here after records are submitted.</p></div>}
        </article>

      </>}
    </div>

    {role === "principal" && <section className="school-dashboard-insights" aria-label="Institutional analytics and early warning indicators">
      <div className="school-dashboard-insights-heading">
        <div><span className="school-dashboard-eyebrow">DECISION SUPPORT</span><h3>Institutional insights</h3><p>Signals combined from attendance, examinations, fee payments and enrollment records.</p></div>
        <span className="school-dashboard-insights-note">Descriptive analytics · not automated decisions</span>
      </div>
      <section className="school-dashboard-leadership-actions" aria-label="Leadership actions">
        <header><div><h4>Priority review queue</h4><p>Evidence-based prompts requiring leadership attention</p></div><span>{leadershipInsights.length} {leadershipInsights.length === 1 ? "item" : "items"}</span></header>
        {leadershipInsights.length ? <div className="school-dashboard-leadership-list">
          {leadershipInsights.map((item) => <article className="school-dashboard-leadership-item" key={item.id}>
            <div className={`school-dashboard-leadership-priority school-dashboard-leadership-priority--${item.priority}`}>{item.priority === "high" ? "Priority" : "Review"}</div>
            <div className="school-dashboard-leadership-copy"><strong>{item.title}</strong><p>{item.detail}</p></div>
            <button type="button" onClick={() => onNavigate?.(item.destination)}>{item.actionLabel} →</button>
          </article>)}
        </div> : <div className="school-dashboard-decision-empty"><span>✓</span><div><strong>No priority review prompts at this time</strong><p>Continue routine monitoring. New prompts appear when the published data meets a review threshold.</p></div></div>}
        <p className="school-dashboard-insight-footnote">{analytics.leadershipInsightsMethodology}</p>
      </section>
      <section className="school-dashboard-forecast-panel" aria-label="Explainable institutional forecasts">
        <header><div><h4>Explainable projections</h4><p>Current-month run rates · low confidence · not calibrated predictions</p></div></header>
        <div className="school-dashboard-forecast-grid">
          <article><span>Month-end net fee collection</span>
            {forecasts.feeCollection?.status === "available" ? <><strong>{money(forecasts.feeCollection.projectedMonthEndNet)}</strong><small>Observed {money(forecasts.feeCollection.observedNet)} · {forecasts.feeCollection.transactionsObserved} transactions</small></> : <><strong>Not enough data</strong><small>{forecasts.feeCollection?.reason || "Current-month payment activity is insufficient."}</small></>}
          </article>
          <article><span>Month-end new enrollments</span>
            {forecasts.enrollment?.status === "available" ? <><strong>{number(forecasts.enrollment.projectedMonthEndEnrollments)}</strong><small>{forecasts.enrollment.observedNewEnrollments} recorded so far this month</small></> : <><strong>Not enough data</strong><small>{forecasts.enrollment?.reason || "Current-month enrollment activity is insufficient."}</small></>}
          </article>
        </div>
        <div className="school-dashboard-forecast-grid">
          <article><span>Academic outcome · next assessment</span>
            {forecasts.academicOutcomes?.status === "available" && forecasts.academicOutcomes.classesProjected?.length ? forecasts.academicOutcomes.classesProjected.map((item) => <div key={item.classId}><strong>{item.className}: {item.projectedNextAveragePercentage}%</strong><small>Latest {item.latestAveragePercentage}% · {item.observedExaminations} comparable exams · {item.confidence} confidence</small></div>) : <><strong>Not enough comparable results</strong><small>{forecasts.academicOutcomes?.reason || "At least three published examinations with marks in the same class are required."}</small></>}
          </article>
        </div>
        <p className="school-dashboard-insight-footnote">{forecasts.methodology} {forecasts.academicOutcomes?.caveat || forecasts.academicOutcomes?.reason} Attendance review indicators are not converted into individual absence probabilities.</p>
      </section>
      <section className="school-dashboard-readiness-panel" aria-label="Data coverage and readiness">
        <header><div><h4>Data Coverage &amp; Readiness</h4><p>How much reliable source data is available for this academic year?</p></div><span className="school-dashboard-readiness-context">Selected academic year</span></header>
        <div className="school-dashboard-readiness-grid">
          {readinessItems.map((item) => <article className="school-dashboard-readiness-card" key={item.key}>
            <div className="school-dashboard-readiness-card-heading"><strong>{item.title}</strong><span className={`school-dashboard-readiness-status school-dashboard-readiness-status--${item.data?.status || "unknown"}`}>{item.data?.status === "ready" ? "Ready" : item.data?.status === "available" ? "Available" : item.data?.status === "insufficient_data" ? "Needs more data" : item.data?.status === "no_records" ? "No records" : item.data?.status === "attention_required" ? "Reconcile" : "Unavailable"}</span></div>
            <p>{item.data?.detail || "Coverage information is not available for this section."}</p>
            <dl>{item.metrics.map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value ?? "—"}</dd></div>)}</dl>
          </article>)}
        </div>
        <p className="school-dashboard-insight-footnote">Readiness reflects record coverage and minimum evidence rules, not school quality. Missing records should be completed in their source modules; this dashboard does not create or infer operational records.</p>
      </section>
      <div className="school-dashboard-insights-grid">
        <article className="school-dashboard-insight-card">
          <header><div><h4>Academic progress</h4><p>Published examination outcomes</p></div></header>
          {performanceTrend.length ? <div className="school-dashboard-insight-bars" role="img" aria-label="Average examination percentage by published examination">
            {performanceTrend.map((item) => <div className="school-dashboard-insight-bar" key={String(item.examinationId)}>
              <div className="school-dashboard-insight-track"><span style={{height:`${Math.max(3,((item.averagePercentage || 0)/performanceMax)*100)}%`}} /></div>
              <strong>{item.averagePercentage == null ? "—" : `${item.averagePercentage}%`}</strong><small title={item.examination}>{item.examination}</small>
            </div>)}
          </div> : <p className="school-dashboard-insight-empty">More published examinations are needed to show an academic trend.</p>}
        </article>
        <article className="school-dashboard-insight-card">
          <header><div><h4>Fee collection trend</h4><p>Net posted payments by month</p></div></header>
          <div className="school-dashboard-fee-collection-rate"><span>Invoice collection rate</span><strong>{report?.fees?.collectionRate == null ? "—" : `${report.fees.collectionRate}%`}</strong><small>Invoice paid amount divided by total invoiced amount</small></div>
          {feeTrend.length ? <div className="school-dashboard-insight-bars" role="img" aria-label="Monthly net fee collections">
            {feeTrend.map((item) => <div className="school-dashboard-insight-bar" key={item.month}>
              <div className="school-dashboard-insight-track"><span style={{height:`${Math.max(3,(Math.max(0,item.net)/feeMax)*100)}%`}} /></div>
              <strong>{money(item.net)}</strong><small>{new Date(`${item.month}-01T00:00:00Z`).toLocaleDateString("en",{month:"short",timeZone:"UTC"})}</small>
            </div>)}
          </div> : <p className="school-dashboard-insight-empty">No fee payment activity in the recent six-month window.</p>}
        </article>
        <article className="school-dashboard-insight-card school-dashboard-insight-card--risk">
          <header><div><h4>Attendance early warning</h4><p>Last 30 days · cohort-level signal</p></div></header>
          {attendanceRisk.studentsAssessed > 0 ? <>
            <div className="school-dashboard-risk-metric"><strong>{attendanceRisk.cohortRiskPercentage}%</strong><span>of assessed students below the 75% attendance threshold</span></div>
            <div className="school-dashboard-risk-detail"><span>{number(attendanceRisk.studentsBelowThreshold)} students flagged</span><span>{number(attendanceRisk.studentsAssessed)} assessed</span></div>
            <p className="school-dashboard-insight-footnote">{analytics.riskMethodology}</p>
          </> : <p className="school-dashboard-insight-empty">Insufficient attendance history. A student needs at least five recorded days to be included.</p>}
        </article>
        <article className="school-dashboard-insight-card school-dashboard-insight-card--enrolment">
          <header><div><h4>Enrollment momentum</h4><p>New enrollment records by month</p></div></header>
          {enrollmentTrend.length ? <div className="school-dashboard-enrollment-list">
            {enrollmentTrend.map((item) => <div key={item.month}><span>{new Date(`${item.month}-01T00:00:00Z`).toLocaleDateString("en",{month:"short",year:"numeric",timeZone:"UTC"})}</span><strong>{number(item.newEnrollments)}</strong></div>)}
          </div> : <p className="school-dashboard-insight-empty">No new enrollment records in the recent six-month window.</p>}
        </article>
      </div>
      <div className="school-dashboard-intelligence-grid">
        <article className="school-dashboard-insight-card">
          <header><div><h4>Class performance comparison</h4><p>Latest published result for each class · lowest averages first</p></div></header>
          {classPerformance.length ? <div className="school-dashboard-comparison-list">
            {classPerformance.map((item) => <div className="school-dashboard-comparison-row" key={String(item.examinationId)}>
              <div><strong>{item.className}</strong><small>{item.examination} · {number(item.studentsAssessed)} students</small></div>
              <span><strong>{item.averagePercentage}%</strong><small>{item.passRate}% pass</small></span>
            </div>)}
          </div> : <p className="school-dashboard-insight-empty">Class comparisons will appear when published examination marks are available.</p>}
        </article>
        <article className="school-dashboard-insight-card">
          <header><div><h4>Subject performance</h4><p>Latest published examination per class · lowest averages first</p></div></header>
          {subjectPerformance.length ? <div className="school-dashboard-comparison-list">
            {subjectPerformance.map((item) => <div className="school-dashboard-comparison-row" key={String(item.subjectId)}>
              <div><strong>{item.subjectName}</strong><small>{number(item.studentsAssessed)} marks · {number(item.classesRepresented)} classes</small></div>
              <span><strong>{item.averagePercentage}%</strong><small>{item.passRate}% pass</small></span>
            </div>)}
          </div> : <p className="school-dashboard-insight-empty">Subject-level insights need marks from the latest published examination.</p>}
          <p className="school-dashboard-insight-footnote">{analytics.academicMethodology}</p>
        </article>
        <article className="school-dashboard-insight-card school-dashboard-watchlist-card">
          <header><div><h4>Students needing attendance support</h4><p>Active enrollments · below 75% over the last 30 days</p></div><button type="button" onClick={() => onNavigate?.("Students")}>Open students →</button></header>
          {attendanceStudents.length ? <div className="school-dashboard-comparison-list">
            {attendanceStudents.map((item) => <div className="school-dashboard-comparison-row" key={String(item.studentId)}>
              <div><strong>{item.name}</strong><small>{item.className}{item.sectionName ? ` · ${item.sectionName}` : ""} · {item.admissionNumber}</small></div>
              <span><strong>{item.attendanceRate}%</strong><small>{number(item.recordedDays)} recorded days</small></span>
            </div>)}
          </div> : <p className="school-dashboard-insight-empty">No students currently meet the attendance early-warning criteria, or there is not yet enough recorded data.</p>}
          <p className="school-dashboard-insight-footnote">This is a review list based on recorded attendance, not a prediction of future absence. Verify context with the class teacher before taking action.</p>
        </article>
        <article className="school-dashboard-insight-card school-dashboard-watchlist-card">
          <header><div><h4>Students needing academic support</h4><p>Latest published examination per class · active enrollments</p></div><button type="button" onClick={() => onNavigate?.("Students")}>Open students →</button></header>
          {academicSupportStudents.length ? <div className="school-dashboard-comparison-list">
            {academicSupportStudents.map((item) => <div className="school-dashboard-comparison-row" key={String(item.enrollmentId)}>
              <div><strong>{item.name}</strong><small>{item.className}{item.sectionName ? ` · ${item.sectionName}` : ""} · {item.reviewReason}</small></div>
              <span><strong>{item.averagePercentage}%</strong><small>{number(item.failedSubjects)} failed subjects</small></span>
            </div>)}
          </div> : <p className="school-dashboard-insight-empty">No currently active students meet the academic review criteria, or published marks are not yet available.</p>}
          <p className="school-dashboard-insight-footnote">{academicSupport.criteria || "This is a descriptive review list based on published marks, not a prediction or an automated student decision."}</p>
        </article>
      </div>
    </section>}
    <div className="school-dashboard-footer">
      <span>Updated {report?.generatedAt ? new Date(report.generatedAt).toLocaleString() : "—"}</span>
      <span>{number(report?.examinations?.published)} published examinations</span>
    </div>
  </section>;
}
