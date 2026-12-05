import { useCallback, useEffect, useMemo, useState } from "react";
import { apiRequest } from "../lib/api.js";
import { useAuth } from "../context/authContext.js";

const schoolRoles = ["student", "parent", "teacher", "principal", "school_admin", "accountant", "librarian", "transport_manager"];
const classRoles = ["student", "parent", "teacher"];
const label = (value) => String(value || "").replaceAll("_", " ").replace(/\\b\\w/g, (letter) => letter.toUpperCase());
const dateTime = (value) => value ? new Date(value).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" }) : "—";

export default function MessagingBroadcastAdmin() {
  const { accessToken } = useAuth();
  const [items, setItems] = useState([]);
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [scope, setScope] = useState("school");
  const [years, setYears] = useState([]);
  const [classes, setClasses] = useState([]);
  const [sections, setSections] = useState([]);
  const [academicYearId, setAcademicYearId] = useState("");
  const [classId, setClassId] = useState("");
  const [sectionId, setSectionId] = useState("");
  const [selectedRoles, setSelectedRoles] = useState(["student", "parent"]);
  const [preview, setPreview] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const availableRoles = scope === "school" ? schoolRoles : classRoles;
  const audience = useMemo(() => ({
    scope, roles: selectedRoles,
    ...(scope !== "school" ? { academicYearId } : {}),
    ...(["class", "section"].includes(scope) ? { classId } : {}),
    ...(scope === "section" ? { sectionId } : {}),
  }), [scope, selectedRoles, academicYearId, classId, sectionId]);

  const load = useCallback(async () => {
    try {
      const response = await apiRequest("/broadcasts", { accessToken });
      if (!response?.success) throw new Error("Unable to load broadcasts.");
      setItems(Array.isArray(response.data) ? response.data : []);
    } catch (err) { setError(err.message || "Unable to load broadcasts."); }
  }, [accessToken]);

  useEffect(() => { void Promise.resolve().then(load); }, [load]);
  useEffect(() => {
    let alive = true;
    apiRequest("/academic-years", { accessToken }).then((response) => {
      if (!alive) return;
      if (!response?.success || !Array.isArray(response.data)) throw new Error("Unable to load academic years.");
      setYears(response.data);
      const active = response.data.find((year) => year.status === "active") || response.data[0];
      setAcademicYearId(active?._id || "");
    }).catch((err) => { if (alive) setError(err.message || "Unable to load academic years."); });
    return () => { alive = false; };
  }, [accessToken]);
  useEffect(() => {
    let alive = true;
    if (!academicYearId || scope === "school") { setClasses([]); return () => { alive = false; }; }
    apiRequest(`/classes?academicYearId=${encodeURIComponent(academicYearId)}`, { accessToken }).then((response) => {
      if (!alive) return;
      if (!response?.success || !Array.isArray(response.data)) throw new Error("Unable to load classes.");
      setClasses(response.data);
      setClassId((current) => response.data.some((item) => item._id === current) ? current : response.data[0]?._id || "");
    }).catch((err) => { if (alive) setError(err.message || "Unable to load classes."); });
    return () => { alive = false; };
  }, [accessToken, academicYearId, scope]);
  useEffect(() => {
    let alive = true;
    if (scope !== "section" || !classId) { setSections([]); setSectionId(""); return () => { alive = false; }; }
    apiRequest(`/sections?classId=${encodeURIComponent(classId)}`, { accessToken }).then((response) => {
      if (!alive) return;
      if (!response?.success || !Array.isArray(response.data)) throw new Error("Unable to load sections.");
      setSections(response.data);
      setSectionId((current) => response.data.some((item) => item._id === current) ? current : response.data[0]?._id || "");
    }).catch((err) => { if (alive) setError(err.message || "Unable to load sections."); });
    return () => { alive = false; };
  }, [accessToken, classId, scope]);

  const previewAudience = async () => {
    setBusy(true); setError(""); setNotice("");
    try {
      const response = await apiRequest("/broadcasts/audience-preview", { method: "POST", accessToken, body: { audience } });
      if (!response?.success) throw new Error(response?.message || "Unable to preview the audience.");
      setPreview(response.data);
    } catch (err) { setError(err.message || "Unable to preview the audience."); }
    finally { setBusy(false); }
  };

  const createDraft = async (event) => {
    event.preventDefault();
    if (!title.trim() || !body.trim() || !selectedRoles.length) return;
    if (scope !== "school" && !academicYearId) { setError("Select an academic year."); return; }
    if (["class", "section"].includes(scope) && !classId) { setError("Select a class."); return; }
    if (scope === "section" && !sectionId) { setError("Select a section."); return; }
    setBusy(true); setError(""); setNotice("");
    try {
      const response = await apiRequest("/broadcasts", { method: "POST", accessToken, body: { title: title.trim(), body: body.trim(), audience } });
      if (!response?.success) throw new Error(response?.message || "Unable to create the broadcast.");
      setTitle(""); setBody(""); setPreview(null);
      setNotice("Broadcast draft created. Review it below before dispatching.");
      await load();
    } catch (err) { setError(err.message || "Unable to create the broadcast."); }
    finally { setBusy(false); }
  };

  const act = async (id, action) => {
    setBusy(true); setError(""); setNotice("");
    try {
      const response = await apiRequest("/broadcasts/" + id + "/" + action, { method: "POST", accessToken });
      if (!response?.success) throw new Error(response?.message || "Unable to update this broadcast.");
      setNotice(action === "dispatch" ? "Broadcast dispatch has started." : "Broadcast cancelled.");
      await load();
    } catch (err) { setError(err.message || "Unable to update this broadcast."); }
    finally { setBusy(false); }
  };

  return <section className="messaging-broadcast-panel">
    <header><div><h3>Broadcasts & announcements</h3><p>Send one-to-many school announcements to the whole school, a class, or a section. The server resolves and verifies the recipient audience.</p></div><button type="button" disabled={busy} onClick={() => void load()}>Refresh</button></header>
    {error && <p className="messaging-error" role="alert">{error}</p>}
    {notice && <p className="messaging-notice" role="status">{notice}</p>}
    <form onSubmit={createDraft}>
      <label>Title<input required maxLength={160} value={title} onChange={(event) => setTitle(event.target.value)} placeholder="Announcement title" /></label>
      <label>Message<textarea required rows="4" maxLength={10000} value={body} onChange={(event) => setBody(event.target.value)} placeholder="Write the announcement…" /></label>
      <label>Audience scope<select value={scope} onChange={(event) => { const next = event.target.value; setScope(next); setPreview(null); setSelectedRoles(next === "school" ? ["student", "parent"] : ["student", "parent", "teacher"]); }}><option value="school">Entire school</option><option value="class">Specific class</option><option value="section">Specific section</option></select></label>
      {scope !== "school" && <label>Academic year<select value={academicYearId} onChange={(event) => { setAcademicYearId(event.target.value); setClassId(""); setSectionId(""); }}><option value="">Select academic year</option>{years.map((year) => <option key={year._id} value={year._id}>{year.name || year.label || year._id}</option>)}</select></label>}
      {["class", "section"].includes(scope) && <label>Class<select value={classId} onChange={(event) => { setClassId(event.target.value); setSectionId(""); }}><option value="">Select class</option>{classes.map((item) => <option key={item._id} value={item._id}>{item.name}</option>)}</select></label>}
      {scope === "section" && <label>Section<select value={sectionId} onChange={(event) => setSectionId(event.target.value)}><option value="">Select section</option>{sections.map((item) => <option key={item._id} value={item._id}>{item.name}</option>)}</select></label>}
      <fieldset><legend>Recipient roles</legend>{availableRoles.map((role) => <label key={role}><input type="checkbox" checked={selectedRoles.includes(role)} onChange={(event) => { setSelectedRoles((current) => event.target.checked ? [...current, role] : current.filter((item) => item !== role)); setPreview(null); }} /> {label(role)}</label>)}</fieldset>
      <div className="messaging-broadcast-actions"><button type="button" disabled={busy || !selectedRoles.length || (scope !== "school" && !academicYearId) || (["class", "section"].includes(scope) && !classId) || (scope === "section" && !sectionId)} onClick={() => void previewAudience()}>Preview audience</button><button type="submit" disabled={busy || !title.trim() || !body.trim() || !selectedRoles.length}>Create draft</button></div>
    </form>
    {preview && <p className="messaging-audience-preview">Audience preview: {preview.total} recipients · {Object.entries(preview.byRole || {}).map(([role, count]) => label(role) + ": " + count).join(" · ")}</p>}
    <div className="messaging-broadcast-list"><h4>Broadcast history</h4>{items.length === 0 ? <p>No broadcasts created yet.</p> : items.map((item) => <article className="messaging-broadcast-row" key={item._id}><div><strong>{item.title}</strong><span>{item.status} · {dateTime(item.createdAt)} · {item.recipientCount || 0} recipients</span></div><div className="messaging-actions">{["draft", "scheduled"].includes(item.status) && <button type="button" disabled={busy} onClick={() => void act(item._id, "dispatch")}>Dispatch now</button>}{["draft", "scheduled"].includes(item.status) && <button type="button" className="secondary" disabled={busy} onClick={() => void act(item._id, "cancel")}>Cancel</button>}</div></article>)}</div>
  </section>;
}
