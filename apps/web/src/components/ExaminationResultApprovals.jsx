import { useCallback, useEffect, useState } from "react";
import { apiRequest } from "../lib/api.js";
import { useAuth } from "../context/authContext.js";
import "./ExaminationResultApprovals.css";

const personName = (person) => [person?.firstName, person?.lastName].filter(Boolean).join(" ") || "School administrator";
const dateLabel = (value) => value ? new Date(value).toLocaleString() : "—";

export default function ExaminationResultApprovals() {
  const { accessToken, user } = useAuth();
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState("");
  const [note, setNote] = useState({});
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const isPrincipal = user?.role === "principal";

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const response = await apiRequest("/examinations/publish-approvals", { accessToken });
      if (!response?.success || !Array.isArray(response.data)) throw new Error("Unable to load result publication requests.");
      setItems(response.data);
    } catch (err) { setError(err?.message || "Unable to load approval requests."); }
    finally { setLoading(false); }
  }, [accessToken]);

  useEffect(() => {\n    let cancelled = false;\n    Promise.resolve().then(() => { if (!cancelled) return load(); });\n    return () => { cancelled = true; };\n  }, [load]);

  const decide = async (item, decision) => {
    const explanation = (note[item.examinationId] || "").trim();
    if (decision === "reject" && explanation.length < 5) {
      setError("Please provide a rejection explanation of at least 5 characters.");
      return;
    }
    setBusyId(item.examinationId); setError(""); setNotice("");
    try {
      const response = await apiRequest(`/examinations/${item.examinationId}/publish/${decision}`, {
        method: "POST", accessToken, body: { note: explanation },
      });
      if (!response?.success) throw new Error(response?.message || "The decision could not be saved.");
      setNotice(decision === "approve" ? "Results approved and published. Student notifications have been queued." : "Publication request rejected.");
      await load();
    } catch (err) { setError(err?.message || "Unable to process this request."); }
    finally { setBusyId(""); }
  };

  return <section className="result-approvals" aria-labelledby="result-approvals-title">
    <header className="result-approvals__header">
      <div><p className="result-approvals__eyebrow">ACADEMIC GOVERNANCE</p><h2 id="result-approvals-title">{isPrincipal ? "Publication approvals" : "Publication requests"}</h2>
        <p>{isPrincipal ? "Review completed examination results before they are released to students and parents." : "Track examination result publication requests and Principal decisions."}</p>
      </div>
      <button type="button" className="result-approvals__refresh" onClick={() => void load()} disabled={loading}>Refresh</button>
    </header>
    <div className="result-approvals__summary">
      <div><strong>{items.filter((item) => item.status === "pending").length}</strong><span>Pending</span></div>
      <div><strong>{items.filter((item) => item.status === "approved").length}</strong><span>Approved</span></div>
      <div><strong>{items.filter((item) => item.status === "rejected").length}</strong><span>Rejected</span></div>
    </div>
    {notice && <p className="result-approvals__notice" role="status">{notice}</p>}
    {error && <p className="result-approvals__error" role="alert">{error}</p>}
    {loading ? <div className="result-approvals__empty">Loading publication requests…</div> : items.length === 0 ?
      <div className="result-approvals__empty"><span className="result-approvals__empty-icon">✓</span><h3>{isPrincipal ? "You’re all caught up" : "No publication requests yet"}</h3><p>{isPrincipal ? "New completed examination requests from School Admin will appear here." : "When completed results are submitted for approval, their status will appear here."}</p></div> :
      <div className="result-approvals__list">{items.map((item) => <article className="result-approvals__item" key={item._id}>
        <div className="result-approvals__item-top"><div><span className={`result-approvals__status result-approvals__status--${item.status}`}>{item.status}</span><h3>{item.examinationName || "Examination results"}</h3></div><time>{dateLabel(item.createdAt)}</time></div>
        <p>Requested by <strong>{personName(item.requestedBy)}</strong> · {item.requestedRole?.replaceAll("_", " ") || "School Admin"}</p>
        {item.status !== "pending" && <div className="result-approvals__decision">Decision by {personName(item.decidedBy)} · {dateLabel(item.decidedAt)}{item.decisionNote ? <p>“{item.decisionNote}”</p> : null}</div>}
        {isPrincipal && item.status === "pending" && <div className="result-approvals__actions">
          <label>Decision note<textarea rows="2" maxLength="500" value={note[item.examinationId] || ""} onChange={(event) => setNote((current) => ({ ...current, [item.examinationId]: event.target.value }))} placeholder="Optional for approval; required when rejecting" /></label>
          <div><button type="button" className="result-approvals__approve" disabled={busyId === item.examinationId} onClick={() => void decide(item, "approve")}>{busyId === item.examinationId ? "Saving…" : "Approve & publish"}</button><button type="button" className="result-approvals__reject" disabled={busyId === item.examinationId} onClick={() => void decide(item, "reject")}>Reject request</button></div>
        </div>}
      </article>)}</div>}
  </section>;
}
