import { useEffect, useMemo, useState } from "react";
import { apiRequest } from "../lib/api.js";
import { useAuth } from "../context/authContext.js";
import "./TeacherTimetablePortal.css";
import TeacherAttendancePortal from "./TeacherAttendancePortal.jsx";
import HomeworkManagement from "./HomeworkManagement.jsx";
import TeacherExaminations from "./TeacherExaminations.jsx";
import TeacherRosterPortal from "./TeacherRosterPortal.jsx";
import TeacherReportsPortal from "./TeacherReportsPortal.jsx";
import AnnouncementManagement from "./AnnouncementManagement.jsx";
import MessagingWorkspace from "./MessagingWorkspace.jsx";

const DAYS = [
  { value: 1, label: "Monday" },
  { value: 2, label: "Tuesday" },
  { value: 3, label: "Wednesday" },
  { value: 4, label: "Thursday" },
  { value: 5, label: "Friday" },
  { value: 6, label: "Saturday" },
];

const timeValue = (value) => {
  const [hours, minutes] = String(value || "00:00").split(":").map(Number);
  return hours * 60 + minutes;
};

export default function TeacherTimetablePortal() {
  const { accessToken, user, logout, schoolContext } = useAuth();
  const [entries, setEntries] = useState([]);
  const [assignments, setAssignments] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [activeView, setActiveView] = useState("overview");
  const [scheduleView, setScheduleView] = useState("week");

  useEffect(() => {
    const controller = new AbortController();
    const load = async () => {
      setLoading(true);
      setError("");
      try {
        const response = await apiRequest("/timetable", { accessToken, signal: controller.signal });
        if (!response?.success || !Array.isArray(response.data)) throw new Error("Unable to load your timetable.");
        if (!controller.signal.aborted) setEntries(response.data);
      } catch (err) {
        if (err.name !== "AbortError" && !controller.signal.aborted) setError(err.message || "Unable to load your timetable.");
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
    };
    void load();
    apiRequest("/teacher-assignments?status=active", { accessToken, signal: controller.signal })
      .then((response) => { if (!controller.signal.aborted && response?.success) setAssignments(response.data || []); })
      .catch((err) => { if (err.name !== "AbortError" && !controller.signal.aborted) setError(err.message); });
    return () => controller.abort();
  }, [accessToken]);

  const sortedEntries = useMemo(
    () => [...entries].sort((a, b) => a.dayOfWeek - b.dayOfWeek || timeValue(a.startTime) - timeValue(b.startTime) || a.periodNumber - b.periodNumber),
    [entries],
  );
  const entriesByDay = useMemo(
    () => DAYS.map((day) => ({ ...day, periods: sortedEntries.filter((entry) => entry.dayOfWeek === day.value) })),
    [sortedEntries],
  );
  const classCount = new Set(entries.map((entry) => entry.classId?._id || entry.classId?.name).filter(Boolean)).size;
  const subjectCount = new Set(entries.map((entry) => entry.assignmentId?.subjectId?._id || entry.assignmentId?.subjectId?.name).filter(Boolean)).size;
  const today = new Date().getDay();
  const todayValue = today === 0 ? null : today;
  const nextTeachingDay = todayValue ? DAYS.find((day) => day.value > todayValue && sortedEntries.some((entry) => entry.dayOfWeek === day.value)) || DAYS.find((day) => sortedEntries.some((entry) => entry.dayOfWeek === day.value)) : DAYS.find((day) => sortedEntries.some((entry) => entry.dayOfWeek === day.value));
  const nextTeachingPeriods = nextTeachingDay ? sortedEntries.filter((entry) => entry.dayOfWeek === nextTeachingDay.value) : [];
  const name = [user?.firstName, user?.lastName].filter(Boolean).join(" ") || "Teacher";

  return (
    <main className="teacher-timetable-page" style={schoolContext?.school?.branding?.primaryColor ? { "--se-primary": schoolContext.school.branding.primaryColor } : undefined}>
      <div className="teacher-workspace-shell">
        <aside className="teacher-sidebar">
          <div className="teacher-sidebar-brand">
            <span className="teacher-sidebar-logo">{schoolContext?.school?.branding?.logoUrl ? <img src={schoolContext.school.branding.logoUrl} alt="" /> : (schoolContext?.school?.name || "S").trim().slice(0, 1).toUpperCase()}</span>
            <span className="teacher-sidebar-brand-copy"><strong title={schoolContext?.school?.name || "SchoolSuite"}>{schoolContext?.school?.name || "SchoolSuite"}</strong><small>TEACHER WORKSPACE</small></span>
          </div>
          <nav className="portal-tabs teacher-workspace-tabs teacher-sidebar-nav" aria-label="Teacher workspace">
            <button type="button" className={activeView === "overview" ? "active" : ""} aria-pressed={activeView === "overview"} onClick={() => setActiveView("overview")}>Dashboard</button>
            <button type="button" className={activeView === "timetable" ? "active" : ""} aria-pressed={activeView === "timetable"} onClick={() => setActiveView("timetable")}>My timetable</button>
            <button type="button" className={activeView === "homework" ? "active" : ""} aria-pressed={activeView === "homework"} onClick={() => setActiveView("homework")}>Assignments</button>
            <button type="button" className={activeView === "students" ? "active" : ""} aria-pressed={activeView === "students"} onClick={() => setActiveView("students")}>My students</button>
            <button type="button" className={activeView === "classes" ? "active" : ""} aria-pressed={activeView === "classes"} onClick={() => setActiveView("classes")}>My classes</button>
            <button type="button" className={activeView === "attendance" ? "active" : ""} aria-pressed={activeView === "attendance"} onClick={() => setActiveView("attendance")}>Attendance</button>
            <button type="button" className={activeView === "reports" ? "active" : ""} aria-pressed={activeView === "reports"} onClick={() => setActiveView("reports")}>Reports</button>
            <button type="button" className={activeView === "exams" ? "active" : ""} aria-pressed={activeView === "exams"} onClick={() => setActiveView("exams")}>Examination marks</button>
            <button type="button" className={activeView === "announcements" ? "active" : ""} aria-pressed={activeView === "announcements"} onClick={() => setActiveView("announcements")}>Announcements</button>
            <button type="button" className={activeView === "messaging" ? "active" : ""} aria-pressed={activeView === "messaging"} onClick={() => setActiveView("messaging")}>Private messages</button>
            <button type="button" className={activeView === "class-groups" ? "active" : ""} aria-pressed={activeView === "class-groups"} onClick={() => setActiveView("class-groups")}>Groups</button>
          </nav>
          <div className="teacher-sidebar-footer"><span>Teaching workspace</span><small>Powered by SchoolSuite</small></div>
        </aside>
        <section className="teacher-workspace-main">
          <header className="student-portal-header teacher-portal-header">
            <div>
              <div className="portal-eyebrow portal-school-identity"><span>{schoolContext?.school?.name || "SCHOOLSUITE"} · TEACHER PORTAL</span></div>
              <h1>Hello, {user?.firstName || "Teacher"} 👋</h1>
              <p>Your teaching day, classes and essential tasks—together in one place.</p>
            </div>
            <div className="portal-account"><span>{name}</span><button type="button" className="portal-signout" onClick={() => void logout()}>Sign out</button></div>
          </header>
          <div className="teacher-workspace-content">
      {activeView === "overview" ? <section className="teacher-overview teacher-overview-shell" aria-label="Teacher overview">
        <div className="teacher-overview-heading">
          <div><span className="teacher-overview-eyebrow">TEACHING OVERVIEW</span><h2>Your teaching at a glance</h2><p>A live snapshot of your timetable and teaching responsibilities.</p></div>
          <span className="teacher-overview-live"><i /> Workspace ready</span>
        </div>
        <div className="teacher-overview-stats">
          <article className="teacher-overview-stat"><span className="teacher-overview-stat-icon blue" aria-hidden="true">◷</span><span className="teacher-overview-stat-label">Weekly periods</span><strong>{entries.length}</strong><small>Scheduled teaching periods</small></article>
          <article className="teacher-overview-stat"><span className="teacher-overview-stat-icon violet" aria-hidden="true">▦</span><span className="teacher-overview-stat-label">Classes on timetable</span><strong>{classCount}</strong><small>Classes you teach</small></article>
          <article className="teacher-overview-stat"><span className="teacher-overview-stat-icon green" aria-hidden="true">◎</span><span className="teacher-overview-stat-label">Subjects on timetable</span><strong>{subjectCount}</strong><small>Distinct subjects assigned</small></article>
          <article className="teacher-overview-stat"><span className="teacher-overview-stat-icon amber" aria-hidden="true">✓</span><span className="teacher-overview-stat-label">Active assignments</span><strong>{assignments.length}</strong><small>Current teaching assignments</small></article>
        </div>
        <article className="teacher-overview-panel teacher-dashboard-assignments">
          <header><div><h3>My assigned classes</h3><p>Classes and subjects assigned to you</p></div><button type="button" onClick={() => setActiveView("classes")}>View all →</button></header>
          {assignments.length ? <div className="teacher-dashboard-assignment-list">{assignments.slice(0,4).map((item) => <button type="button" className="teacher-dashboard-assignment" key={item._id} onClick={() => setActiveView("classes")}><span className="teacher-dashboard-assignment-mark">{(item.subjectId?.name || "S").slice(0,1).toUpperCase()}</span><span><strong>{item.classId?.name || "Class"}{item.sectionId?.name ? ` · ${item.sectionId.name}` : " · All sections"}</strong><small>{item.subjectId?.name || "Subject"} · {item.academicYearId?.name || "Academic year"}</small></span><span aria-hidden="true">→</span></button>)}</div> : <p className="teacher-overview-empty">No active teaching assignments found.</p>}
        </article>
        <div className="teacher-overview-panels">
          <article className="teacher-overview-panel teacher-dashboard-schedule">
            <header><div><h3>{todayValue ? `Today's schedule · ${DAYS.find((day) => day.value === todayValue)?.label}` : "Weekend schedule"}</h3><p>Your periods for today, based on the active timetable.</p></div><button type="button" onClick={() => setActiveView("timetable")}>View timetable →</button></header>
            {loading ? <p className="teacher-overview-empty">Loading today's schedule…</p> : todayValue && sortedEntries.some((entry) => entry.dayOfWeek === todayValue) ?
              sortedEntries.filter((entry) => entry.dayOfWeek === todayValue).map((entry) => <div className="teacher-dashboard-period" key={entry._id}><strong>{entry.startTime} – {entry.endTime}</strong><span>{entry.assignmentId?.subjectId?.name || "Subject"} · {entry.classId?.name || "Class"}{entry.sectionId?.name ? ` · ${entry.sectionId.name}` : ""}</span><small>Period {entry.periodNumber}{entry.room ? ` · ${entry.room}` : ""}</small></div>) :
              <div className="teacher-overview-empty teacher-schedule-empty"><strong>No periods scheduled today.</strong>{nextTeachingDay ? <><span>Your next teaching day is {nextTeachingDay.label}.</span>{nextTeachingPeriods.slice(0,2).map((entry) => <small key={entry._id}>{entry.startTime} · {entry.assignmentId?.subjectId?.name || "Subject"} · {entry.classId?.name || "Class"}{entry.sectionId?.name ? ` · ${entry.sectionId.name}` : ""}</small>)}</> : <span>No upcoming timetable periods are currently assigned.</span>}</div>}
          </article>
          <article className="teacher-overview-panel teacher-dashboard-quick">
            <header><div><h3>Quick access</h3><p>Common teaching tasks</p></div></header>
            <div className="teacher-dashboard-actions">
              <button type="button" onClick={() => setActiveView("attendance")}>Mark attendance <span>→</span></button>
              <button type="button" onClick={() => setActiveView("students")}>View my students <span>→</span></button>
              <button type="button" onClick={() => setActiveView("homework")}>Manage homework <span>→</span></button>
              <button type="button" onClick={() => setActiveView("exams")}>Examination marks <span>→</span></button>
              <button type="button" onClick={() => setActiveView("reports")}>Attendance reports <span>→</span></button>
            </div>
          </article>
        </div>
      </section> : activeView === "students" ? <TeacherRosterPortal accessToken={accessToken} assignments={assignments} /> : activeView === "reports" ? <TeacherReportsPortal accessToken={accessToken} assignments={assignments} /> : activeView === "timetable" ? <>
        {error && <p className="teacher-timetable-error" role="alert">{error}</p>}
        {!loading && !error && entries.length > 0 && (
          <section className="teacher-timetable-summary" aria-label="Timetable summary">
            <article><strong>{entries.length}</strong><span>Weekly periods</span></article>
            <article><strong>{classCount}</strong><span>Classes assigned</span></article>
            <article><strong>{subjectCount}</strong><span>Subjects assigned</span></article>
          </section>
        )}
        {!loading && !error && entries.length > 0 && (
          <div className="teacher-timetable-view-toggle" role="group" aria-label="Timetable layout">
            <button type="button" className={scheduleView === "week" ? "active" : ""} aria-pressed={scheduleView === "week"} onClick={() => setScheduleView("week")}>Weekly view</button>
            <button type="button" className={scheduleView === "list" ? "active" : ""} aria-pressed={scheduleView === "list"} onClick={() => setScheduleView("list")}>List view</button>
            <button type="button" className="teacher-timetable-print-button" onClick={() => window.print()}>Print timetable</button>
          </div>
        )}
        <div className="teacher-timetable-print-area">
        <div className="teacher-timetable-print-heading"><h2>Teacher Timetable</h2><p>{name}</p></div>
        {loading ? <p className="teacher-timetable-empty">Loading your timetable…</p> : entries.length === 0 ? (
          <p className="teacher-timetable-empty">No active timetable periods are assigned to you yet. Please contact your school administrator.</p>
        ) : scheduleView === "list" ? (
          <div className="teacher-timetable-list" role="region" aria-label="Timetable periods">
            {sortedEntries.map((entry) => {
              const day = DAYS.find((item) => item.value === entry.dayOfWeek);
              return <article className="teacher-timetable-period" key={entry._id}>
                <div className="teacher-timetable-period-day">{day?.label || "Day"}</div>
                <div className="teacher-timetable-period-time"><strong>{entry.startTime} – {entry.endTime}</strong><span>Period {entry.periodNumber}</span></div>
                <div className="teacher-timetable-period-main"><h3>{entry.assignmentId?.subjectId?.name || "Subject"}</h3><p>{entry.classId?.name || "Class"}{entry.sectionId?.name ? ` · Section ${entry.sectionId.name}` : ""}</p></div>
                <div className="teacher-timetable-room">{entry.room || "Room not assigned"}</div>
              </article>;
            })}
          </div>
        ) : (
          <div className="teacher-timetable-days">
            {entriesByDay.map((day) => (
              <section className={`teacher-timetable-day${todayValue === day.value ? " is-today" : ""}`} key={day.value}>
                <h2>{day.label}{todayValue === day.value && <span className="teacher-timetable-today">Today</span>}</h2>
                {day.periods.length ? <div className="teacher-timetable-periods">
                  {day.periods.map((entry) => <article className="teacher-timetable-period" key={entry._id}>
                    <div className="teacher-timetable-period-time"><strong>{entry.startTime} – {entry.endTime}</strong><span>Period {entry.periodNumber}</span></div>
                    <div className="teacher-timetable-period-main"><h3>{entry.assignmentId?.subjectId?.name || "Subject"}</h3><p>{entry.classId?.name || "Class"}{entry.sectionId?.name ? ` · Section ${entry.sectionId.name}` : ""}</p></div>
                    <div className="teacher-timetable-room">{entry.room || "Room not assigned"}</div>
                  </article>)}
                </div> : <p className="teacher-timetable-no-periods">No periods assigned</p>}
              </section>
            ))}
          </div>
        )}
        </div>
      </> : activeView === "attendance" ? <TeacherAttendancePortal /> : activeView === "homework" ? <HomeworkManagement /> : activeView === "exams" ? <TeacherExaminations /> : activeView === "announcements" ? <AnnouncementManagement /> : activeView === "messaging" ? <MessagingWorkspace mode="teacher" section="private" /> : activeView === "class-groups" ? <MessagingWorkspace mode="teacher" section="groups" /> : activeView === "classes" ? <section className="teacher-classes"><h2>My assigned classes and subjects</h2><p>Assignments are managed by your school administrator.</p>{assignments.length ? <div className="teacher-classes-grid">{assignments.map((item) => <article key={item._id}><h3>{item.classId?.name || "Class"}{item.sectionId?.name ? ` · ${item.sectionId.name}` : " · All sections"}</h3><p><strong>{item.subjectId?.name || "Subject"}</strong></p><small>{item.academicYearId?.name || "Academic year"}</small></article>)}</div> : <p>No active teaching assignments found.</p>}</section> : <>
        {error && <p className="teacher-timetable-error" role="alert">{error}</p>}
        {!loading && !error && entries.length > 0 && (
          <section className="teacher-timetable-summary" aria-label="Timetable summary">
            <article><strong>{entries.length}</strong><span>Weekly periods</span></article>
            <article><strong>{classCount}</strong><span>Classes assigned</span></article>
            <article><strong>{subjectCount}</strong><span>Subjects assigned</span></article>
          </section>
        )}
        {!loading && !error && entries.length > 0 && (
          <div className="teacher-timetable-view-toggle" role="group" aria-label="Timetable layout">
            <button type="button" className={scheduleView === "week" ? "active" : ""} aria-pressed={scheduleView === "week"} onClick={() => setScheduleView("week")}>Weekly view</button>
            <button type="button" className={scheduleView === "list" ? "active" : ""} aria-pressed={scheduleView === "list"} onClick={() => setScheduleView("list")}>List view</button>
            <button type="button" className="teacher-timetable-print-button" onClick={() => window.print()}>Print timetable</button>
          </div>
        )}
        <div className="teacher-timetable-print-area">
        <div className="teacher-timetable-print-heading"><h2>Teacher Timetable</h2><p>{name}</p></div>
        {loading ? <p className="teacher-timetable-empty">Loading your timetable…</p> : entries.length === 0 ? (
          <p className="teacher-timetable-empty">No active timetable periods are assigned to you yet. Please contact your school administrator.</p>
        ) : scheduleView === "list" ? (
          <div className="teacher-timetable-list" role="region" aria-label="Timetable periods">
            {sortedEntries.map((entry) => {
              const day = DAYS.find((item) => item.value === entry.dayOfWeek);
              return <article className="teacher-timetable-period" key={entry._id}>
                <div className="teacher-timetable-period-day">{day?.label || "Day"}</div>
                <div className="teacher-timetable-period-time"><strong>{entry.startTime} – {entry.endTime}</strong><span>Period {entry.periodNumber}</span></div>
                <div className="teacher-timetable-period-main"><h3>{entry.assignmentId?.subjectId?.name || "Subject"}</h3><p>{entry.classId?.name || "Class"}{entry.sectionId?.name ? ` · Section ${entry.sectionId.name}` : ""}</p></div>
                <div className="teacher-timetable-room">{entry.room || "Room not assigned"}</div>
              </article>;
            })}
          </div>
        ) : (
          <div className="teacher-timetable-days">
            {entriesByDay.map((day) => (
              <section className={`teacher-timetable-day${todayValue === day.value ? " is-today" : ""}`} key={day.value}>
                <h2>{day.label}{todayValue === day.value && <span className="teacher-timetable-today">Today</span>}</h2>
                {day.periods.length ? <div className="teacher-timetable-periods">
                  {day.periods.map((entry) => <article className="teacher-timetable-period" key={entry._id}>
                    <div className="teacher-timetable-period-time"><strong>{entry.startTime} – {entry.endTime}</strong><span>Period {entry.periodNumber}</span></div>
                    <div className="teacher-timetable-period-main"><h3>{entry.assignmentId?.subjectId?.name || "Subject"}</h3><p>{entry.classId?.name || "Class"}{entry.sectionId?.name ? ` · Section ${entry.sectionId.name}` : ""}</p></div>
                    <div className="teacher-timetable-room">{entry.room || "Room not assigned"}</div>
                  </article>)}
                </div> : <p className="teacher-timetable-no-periods">No periods assigned</p>}
              </section>
            ))}
          </div>
        )}
        </div>
      </>}
      </div>
        </section>
      </div>
    </main>
  );
}
