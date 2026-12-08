import { useEffect, useMemo, useState } from "react";
import { apiRequest } from "../lib/api.js";
import "./TeacherRosterPortal.css";

const keyOf = (item) => [
  item.academicYearId?._id || item.academicYearId,
  item.classId?._id || item.classId,
  item.sectionId?._id || item.sectionId || "all",
].join(":");

export default function TeacherRosterPortal({ accessToken, assignments = [] }) {
  const scopes = useMemo(() => {
    const unique = new Map();
    assignments.forEach((item) => { const key = keyOf(item); if (!unique.has(key)) unique.set(key, item); });
    return [...unique.entries()].map(([key, item]) => ({ key, item }));
  }, [assignments]);
  const [selectedKey, setSelectedKey] = useState("");
  const [students, setStudents] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const selected = scopes.find((scope) => scope.key === selectedKey) || scopes[0];

  useEffect(() => {
    if (!selected) return undefined;
    const controller = new AbortController();
    const timer = setTimeout(async () => {
      setLoading(true); setError("");
      const assignment = selected.item;
      const yearId = assignment.academicYearId?._id || assignment.academicYearId;
      const classId = assignment.classId?._id || assignment.classId;
      const sectionId = assignment.sectionId?._id || assignment.sectionId;
      const params = new URLSearchParams({ academicYearId: String(yearId), classId: String(classId), status: "active" });
      if (sectionId) params.set("sectionId", String(sectionId));
      try {
        const response = await apiRequest(`/enrollments?${params.toString()}`, { accessToken, signal: controller.signal });
        if (!response?.success || !Array.isArray(response.data)) throw new Error("Unable to load your assigned student roster.");
        if (!controller.signal.aborted) setStudents(response.data);
      } catch (err) {
        if (err.name !== "AbortError" && !controller.signal.aborted) { setStudents([]); setError(err.message || "Unable to load your assigned student roster."); }
      } finally { if (!controller.signal.aborted) setLoading(false); }
    }, 0);
    return () => { clearTimeout(timer); controller.abort(); };
  }, [accessToken, selected]);

  return <section className="teacher-roster" aria-labelledby="teacher-roster-title">
    <header className="teacher-roster-heading">
      <div>
        <span className="teacher-roster-eyebrow">TEACHING RESPONSIBILITIES</span>
        <h2 id="teacher-roster-title">My students</h2>
        <p>Student records for the classes and sections assigned to you.</p>
      </div>
      <div className="teacher-roster-count" aria-live="polite">
        <strong>{students.length}</strong>
        <span>{students.length === 1 ? "student" : "students"} {loading ? "loading" : "in this section"}</span>
      </div>
    </header>
    {scopes.length ? <div className="teacher-roster-toolbar">
      <label className="teacher-roster-filter">
        <span>Assigned class and section</span>
        <select value={selected?.key || ""} onChange={(event) => setSelectedKey(event.target.value)}>
          {scopes.map(({ key, item }) => <option key={key} value={key}>
            {item.classId?.name || "Class"}{item.sectionId?.name ? ` · Section ${item.sectionId.name}` : " · All sections"} — {item.academicYearId?.name || "Academic year"}
          </option>)}
        </select>
      </label>
      <span className="teacher-roster-scope-note">Roster is restricted to your active teaching assignments</span>
    </div> : <div className="teacher-roster-empty"><strong>No teaching assignments yet</strong><p>Your assigned classes and students will appear here once the school administrator assigns them.</p></div>}
    {error && <p className="teacher-timetable-error" role="alert">{error}</p>}
    {scopes.length > 0 && <div className="teacher-roster-table-wrap">
      <table>
        <thead><tr><th>Admission no.</th><th>Student</th><th>Section</th><th>Enrollment date</th><th>Status</th></tr></thead>
        <tbody>
          {loading ? <tr><td colSpan="5" className="teacher-roster-state">Loading assigned students…</td></tr> : students.length ? students.map((enrollment) => <tr key={enrollment._id}>
            <td data-label="Admission no."><span className="teacher-roster-admission">{enrollment.studentId?.admissionNumber || "—"}</span></td>
            <td data-label="Student"><strong className="teacher-roster-student-name">{[enrollment.studentId?.firstName, enrollment.studentId?.lastName].filter(Boolean).join(" ") || "—"}</strong></td>
            <td data-label="Section">{enrollment.sectionId?.name || "—"}</td>
            <td data-label="Enrollment date">{enrollment.enrollmentDate ? new Date(enrollment.enrollmentDate).toLocaleDateString() : "—"}</td>
            <td data-label="Status"><span className={`teacher-roster-status ${enrollment.status === "active" ? "is-active" : ""}`}>{enrollment.status || "—"}</span></td>
          </tr>) : !error && !loading ? <tr><td colSpan="5" className="teacher-roster-state">No students found in this class or section.</td></tr> : null}
        </tbody>
      </table>
    </div>}
  </section>;
}
