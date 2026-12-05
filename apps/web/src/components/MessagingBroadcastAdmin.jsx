import { useCallback, useEffect, useState } from "react";
import { apiRequest } from "../lib/api.js";
import { useAuth } from "../context/authContext.js";

const roles = ["student", "parent", "teacher"];
const label = (value) => String(value || "").replaceAll("_", " ").replace(/\\b\\w/g, (letter) => letter.toUpperCase());
const dateTime = (value) => value ? new Date(value).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" }) : "—";

export default function MessagingBroadcastAdmin() {
  const { accessToken } = useAuth();
  const [items, setItems] = useState([]);
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [selectedRoles, setSelectedRoles] = useState(["student", "parent"]);
  const [preview, setPreview] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const load = useCallback(async () => {
    try {
      const response = await apiRequest("/broadcasts", { accessToken });
      if (!response?.success) throw new Error("Unable to load broadcasts.");
      setItems(Array.isArray(response.data) ? response.data : []);
    } catch (err) { setError(err.message || "Unable to load broadcasts."); }
  }, [accessToken]);

  useEffect(() => { void Promise.resolve().then(load); }, [load]);

  const audience = { scope: "school", roles: selectedRoles };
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
    <header><div><h3>School broadcast</h3><p>Publish in-app announcements to active school recipients. Audience membership is resolved by the server.</p></div><button type="button" disabled={busy} onClick={() => void load()}>Refresh</button></header>
    {error && <p className="messaging-error" role="alert">{error}</p>}
    {notice && <p className="messaging-notice" role="status">{notice}</p>}
    <form onSubmit={createDraft}>
      <label>Title<input required maxLength={160} value={title} onChange={(event) => setTitle(event.target.value)} placeholder="Announcement title" /></label>
      <label>Message<textarea required rows="4" maxLength={10000} value={body} onChange={(event) => setBody(event.target.value)} placeholder="Write the announcement…" /></label>
      <fieldset><legend>Recipient roles</legend>{roles.map((role) => <label key={role}><input type="checkbox" checked={selectedRoles.includes(role)} onChange={(event) => setSelectedRoles((current) => event.target.checked ? [...current, role] : current.filter((item) => item !== role))} /> {label(role)}</label>)}</fieldset>
      <div className="messaging-broadcast-actions"><button type="button" disabled={busy || !selectedRoles.length} onClick={() => void previewAudience()}>Preview audience</button><button type="submit" disabled={busy || !title.trim() || !body.trim() || !selectedRoles.length}>Create draft</button></div>
    </form>
    {preview && <p className="messaging-audience-preview">Audience preview: {preview.total} recipients · {Object.entries(preview.byRole || {}).map(([role, count]) => label(role) + ": " + count).join(" · ")}</p>}
    <div className="messaging-broadcast-list"><h4>Broadcast history</h4>{items.length === 0 ? <p>No broadcasts created yet.</p> : items.map((item) => <article className="messaging-broadcast-row" key={item._id}><div><strong>{item.title}</strong><span>{item.status} · {dateTime(item.createdAt)} · {item.recipientCount || 0} recipients</span></div><div className="messaging-actions">{["draft", "scheduled"].includes(item.status) && <button type="button" disabled={busy} onClick={() => void act(item._id, "dispatch")}>Dispatch now</button>}{["draft", "scheduled"].includes(item.status) && <button type="button" className="secondary" disabled={busy} onClick={() => void act(item._id, "cancel")}>Cancel</button>}</div></article>)}</div>
  </section>;
}
