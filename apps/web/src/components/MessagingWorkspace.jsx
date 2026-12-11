import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { apiRequest } from "../lib/api.js";
import { useAuth } from "../context/authContext.js";
import MessagingRecipientTree from "./MessagingRecipientTree.jsx";
import "./MessagingWorkspace.css";

const API_ROOT = "/messaging/unified";
const ATTACHMENT_ROLE_OPTIONS = [["school_admin", "School Administrator"], ["principal", "Principal"], ["teacher", "Teacher"], ["accountant", "Accountant"], ["librarian", "Librarian"], ["transport_manager", "Transport Manager"], ["parent", "Parent / Guardian"], ["student", "Student"]];
const ATTACHMENT_CONVERSATION_OPTIONS = [["parent_teacher", "Parent / teacher conversations"], ["student_teacher", "Student ↔ Teacher"], ["direct", "Other private conversations"], ["staff_direct", "Staff one-to-one"], ["group", "General groups"], ["class_group", "Class / section groups"], ["staff_group", "Staff groups"], ["parent_group", "Parent groups"]];
const displayName = (person, fallback = "School user") => {
  if (!person) return fallback;
  if (typeof person === "string") return person;
  const firstName = person.firstName || person.first_name || "";
  const lastName = person.lastName || person.last_name || "";
  return [firstName, lastName].filter(Boolean).join(" ")
    || person.fullName || person.full_name || person.displayName || person.name || fallback;
};
const oversightDisplayName = (person, fallback, secondary) => {
  const name = displayName(person, "");
  if (name) return name;
  return secondary ? `${fallback} · ${secondary}` : fallback;
};
const dateTime = (value) => value ? new Date(value).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" }) : "—";
const idOf = (value) => String(value?._id || value || "");
const roleLabel = (role) => String(role || "member").replaceAll("_", " ").replace(/\b\w/g, (letter) => letter.toUpperCase());
const GROUP_CONVERSATION_TYPES = new Set(["group", "class_group", "staff_group", "parent_group"]);
function resolveConversationCounterpart(conversation, currentUserId, contacts) {
  if (!conversation) return null;
  if (conversation.counterpart && (conversation.counterpart.firstName || conversation.counterpart.lastName || conversation.counterpart.name)) {
    return conversation.counterpart;
  }
  const explicitIds = [
    conversation.recipientUserId,
    conversation.parentUserId,
    conversation.teacherUserId,
    conversation.studentUserId,
  ].filter(Boolean).map(idOf).filter((id) => id && id !== currentUserId);
  for (const id of explicitIds) {
    const match = contacts.find((contact) => idOf(contact.userId) === id);
    if (match) return match;
  }
  return conversation.contextType === "student" ? { firstName: "Student conversation" } : null;
}
function conversationTitle(conversation, currentUserId, contacts) {
  if (GROUP_CONVERSATION_TYPES.has(conversation?.type)) return conversation.title || "Group conversation";
  const counterpart = resolveConversationCounterpart(conversation, currentUserId, contacts);
  return counterpart ? displayName(counterpart) : (conversation?.title || "Private conversation");
}

export default function MessagingWorkspace({ mode, section = "all" }) {
  const { accessToken, user } = useAuth();
  const [contacts, setContacts] = useState([]);
  const [assignedStudentGroups, setAssignedStudentGroups] = useState([]);
  const [conversations, setConversations] = useState([]);
  const [oversight, setOversight] = useState([]);
  const [attachmentPolicy, setAttachmentPolicy] = useState(null);
  const [canUploadAttachments, setCanUploadAttachments] = useState(false);
  const [attachmentConversationTypePermissions, setAttachmentConversationTypePermissions] = useState({});
  const [savingAttachmentPolicy, setSavingAttachmentPolicy] = useState(false);
  const [classGroupMessagingEnabled, setClassGroupMessagingEnabled] = useState(false);
  const [classMessageTitle, setClassMessageTitle] = useState("");
  const [classMessageBody, setClassMessageBody] = useState("");
  const [classMessageAudience, setClassMessageAudience] = useState("");
  const [classMessageMode, setClassMessageMode] = useState("discussion");
  const [savingClassMessage, setSavingClassMessage] = useState(false);
  const [active, setActive] = useState(null);
  const [messages, setMessages] = useState([]);
  const [studentSelections, setStudentSelections] = useState({});
  const [selectedRecipientId, setSelectedRecipientId] = useState("");
  const [selectedRecipientStudentId, setSelectedRecipientStudentId] = useState("");
  const [firstMessages, setFirstMessages] = useState({});
  const [invitations, setInvitations] = useState([]);
  const [stagedAttachments, setStagedAttachments] = useState([]);
  const [attachmentScannerAvailable, setAttachmentScannerAvailable] = useState(null);
  const [scannerToast, setScannerToast] = useState(null);
  const previousScannerAvailability = useRef(null);
  const [exportJobs, setExportJobs] = useState([]);
  const [exportRangeStart, setExportRangeStart] = useState("");
  const [exportRangeEnd, setExportRangeEnd] = useState("");
  const [groupTitle, setGroupTitle] = useState("");
  const [groupDescription, setGroupDescription] = useState("");
  const [groupMemberIds, setGroupMemberIds] = useState([]);
  const [staffGroupSearch, setStaffGroupSearch] = useState("");
  const [groupMembers, setGroupMembers] = useState([]);
  const [reply, setReply] = useState("");
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [showRecipientBrowser, setShowRecipientBrowser] = useState(mode !== "student");
  const [activeSection, setActiveSection] = useState(section === "all" && mode === "admin" ? "private" : section);

  const contactById = useMemo(() => new Map(contacts.map((contact) => [idOf(contact.userId), contact])), [contacts]);
  const activeConversationId = active?._id;
  const currentMembership = active?.membership;
  const myUserId = idOf(currentMembership?.userId);
  const loadWorkspace = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      if (mode === "admin") {
        const [oversightResponse, conversationResponse, contactResponse, invitationResponse, policyResponse, attachmentPermissionResponse] = await Promise.all([
          apiRequest("/messaging/oversight", { accessToken }),
          apiRequest(`${API_ROOT}/conversations`, { accessToken }),
          apiRequest(`${API_ROOT}/contacts`, { accessToken }),
          apiRequest(`${API_ROOT}/invitations`, { accessToken }),
          user?.role === "school_admin"
            ? apiRequest(`${API_ROOT}/policy`, { accessToken })
            : Promise.resolve({ success: true, data: null }),
          apiRequest(`${API_ROOT}/policy/attachments/me`, { accessToken }),
        ]);
        if (!oversightResponse?.success || !conversationResponse?.success || !contactResponse?.success || !invitationResponse?.success
          || (user?.role === "school_admin" && !policyResponse?.success)
          || !attachmentPermissionResponse?.success) {
          throw new Error("Unable to load School Communications.");
        }
        setAttachmentPolicy(policyResponse.data || null);
        setClassGroupMessagingEnabled(policyResponse.data?.classGroupMessagingEnabled === true);
        setCanUploadAttachments(attachmentPermissionResponse.data?.canUploadAttachments === true);
        setAttachmentConversationTypePermissions(attachmentPermissionResponse.data?.attachmentConversationTypePermissions || {});
        setOversight(oversightResponse.data || []);
        setConversations(conversationResponse.data || []);
        setContacts(contactResponse.data || []);
        setAssignedStudentGroups(contactResponse.assignedStudentGroups || []);
        setClassGroupMessagingEnabled(contactResponse.classGroupMessagingEnabled === true);
        setInvitations(invitationResponse.data || []);
      } else {
        const [conversationResponse, contactResponse, attachmentPermissionResponse] = await Promise.all([
          apiRequest(`${API_ROOT}/conversations`, { accessToken }),
          apiRequest(`${API_ROOT}/contacts`, { accessToken }),
          apiRequest(`${API_ROOT}/policy/attachments/me`, { accessToken }),
        ]);
        if (!conversationResponse?.success || !contactResponse?.success || !attachmentPermissionResponse?.success) throw new Error("Unable to load messaging workspace.");
        setCanUploadAttachments(attachmentPermissionResponse.data?.canUploadAttachments === true);
        setAttachmentConversationTypePermissions(attachmentPermissionResponse.data?.attachmentConversationTypePermissions || {});
        const invitationResponse = await apiRequest(API_ROOT + "/invitations", { accessToken });
        if (!invitationResponse?.success) throw new Error("Unable to load group invitations.");
        setConversations(conversationResponse.data || []);
        setContacts(contactResponse.data || []);
        setAssignedStudentGroups(contactResponse.assignedStudentGroups || []);
        setClassGroupMessagingEnabled(contactResponse.classGroupMessagingEnabled === true);
        setInvitations(invitationResponse.data || []);
      }
    } catch (err) {
      setError(err.message || "Unable to load messaging workspace.");
    } finally {
      setLoading(false);
    }
  }, [accessToken, mode, user]);

  useEffect(() => { void Promise.resolve().then(() => loadWorkspace()); }, [loadWorkspace]);
  // Keep the inbox and open thread current while users remain online. The
  // database is authoritative, so offline recipients still see persisted
  // messages when they next sign in.
  const refreshLiveUpdates = useCallback(async () => {
    if (!accessToken) return;
    try {
      const conversationResponse = await apiRequest(`${API_ROOT}/conversations`, { accessToken });
      if (conversationResponse?.success) setConversations(conversationResponse.data || []);
      if (activeConversationId) {
        const messageResponse = await apiRequest(`${API_ROOT}/conversations/${activeConversationId}/messages`, { accessToken });
        if (messageResponse?.success) setMessages(messageResponse.data || []);
      }
    } catch {
      // Preserve the last successful inbox and thread if a background refresh fails.
    }
  }, [accessToken, activeConversationId]);

  useEffect(() => {
    if (!accessToken) return undefined;
    const timer = window.setInterval(() => { void refreshLiveUpdates(); }, 5000);
    return () => window.clearInterval(timer);
  }, [accessToken, refreshLiveUpdates]);


  const loadGroupMembers = async (conversationId) => {
    const response = await apiRequest(`${API_ROOT}/groups/${conversationId}/members`, { accessToken });
    if (!response?.success) throw new Error("Unable to load group members.");
    setGroupMembers(Array.isArray(response.data) ? response.data : []);
  };

  const loadExports = async (conversationId) => {
    const response = await apiRequest(`${API_ROOT}/conversations/${conversationId}/exports`, { accessToken });
    if (!response?.success) throw new Error("Unable to load conversation exports.");
    setExportJobs(Array.isArray(response.data) ? response.data : []);
  };

  const openConversation = async (conversation) => {
    setActive(conversation);
    setMessages([]);
    setReply("");
    setError("");
    try {
      const response = await apiRequest(`${API_ROOT}/conversations/${conversation._id}/messages`, { accessToken });
      if (!response?.success) throw new Error("Unable to load conversation messages.");
      setMessages(response.data || []);
      setStagedAttachments([]);
      if (["staff_group", "class_group"].includes(conversation.type)) await loadGroupMembers(conversation._id);
      else setGroupMembers([]);
      await loadExports(conversation._id);
      await apiRequest(`${API_ROOT}/conversations/${conversation._id}/read`, {
        method: "PATCH", accessToken, body: {},
      });
      setConversations((current) => current.map((item) => item._id === conversation._id
        ? { ...item, membership: { ...item.membership, lastReadAt: new Date().toISOString(), lastReadMessageId: response.data?.at(-1)?._id || item.lastMessageId } }
        : item));
      setActive((current) => current?._id === conversation._id
        ? { ...current, membership: { ...current.membership, lastReadAt: new Date().toISOString(), lastReadMessageId: response.data?.at(-1)?._id || current.lastMessageId } }
        : current);
    } catch (err) {
      setError(err.message || "Unable to open this conversation.");
    }
  };

  const startConversation = async (contact) => {
    const recipientUserId = idOf(contact.userId);
    const studentId = studentSelections[recipientUserId] || selectedRecipientStudentId || contact.studentIds?.[0] || "";
    const firstMessage = firstMessages[recipientUserId] || "";
    if (!recipientUserId || !firstMessage.trim()) {
      setError("Write a message before starting the conversation.");
      return;
    }
    if (mode === "parent" && !studentId) {
      setError("No active linked student is available for this teacher.");
      return;
    }
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const created = await apiRequest(`${API_ROOT}/conversations`, {
        method: "POST", accessToken,
        body: { recipientUserId, recipientRole: contact.role, ...(studentId ? { studentId } : {}) },
      });
      if (!created?.success || !created.data?.conversation) throw new Error(created?.message || "Unable to start this conversation.");
      const conversation = created.data.conversation;
      const sent = await apiRequest(`${API_ROOT}/conversations/${conversation._id}/messages`, {
        method: "POST", accessToken, body: { body: firstMessage.trim() },
      });
      if (!sent?.success) throw new Error(sent?.message || "Conversation created, but the first message could not be sent. Open it and try again.");
      setFirstMessages((current) => ({ ...current, [recipientUserId]: "" }));
      setNotice("Your message has been sent.");
      await loadWorkspace();
      const refreshed = await apiRequest(`${API_ROOT}/conversations`, { accessToken });
      const saved = refreshed?.data?.find((item) => item._id === conversation._id) || conversation;
      await openConversation(saved);
    } catch (err) {
      setError(err.message || "Unable to start this conversation.");
      await loadWorkspace();
    } finally {
      setBusy(false);
    }
  };

  const respondToInvitation = async (conversationId, accept) => {
    setBusy(true); setError(""); setNotice("");
    try {
      const response = await apiRequest(API_ROOT + "/groups/" + conversationId + "/invitation", { method: "PATCH", accessToken, body: { accept } });
      if (!response?.success) throw new Error(response?.message || "Unable to update this invitation.");
      setNotice(accept ? "Group invitation accepted." : "Group invitation declined.");
      await loadWorkspace();
    } catch (err) { setError(err.message || "Unable to update this invitation."); }
    finally { setBusy(false); }
  };

  const uploadAttachment = async (file) => {
    if (!active || !file) return;
    setBusy(true); setError(""); setNotice("");
    try {
      const response = await apiRequest(`${API_ROOT}/conversations/${active._id}/attachments`, { method: "POST", accessToken, body: file, headers: { "X-File-Name": file.name, "X-File-Mime": file.type || "application/octet-stream" } });
      if (!response?.success) throw new Error(response?.message || "Unable to upload this attachment.");
      setStagedAttachments((current) => [...current, response.data]);
      setNotice("Attachment uploaded. It must pass the security scan before it can be sent.");
    } catch (err) { setError(err.message || "Unable to upload this attachment."); }
    finally { setBusy(false); }
  };

  const refreshAttachmentStatus = useCallback(async (attachmentId) => {
    if (!active) return;
    try {
      const response = await apiRequest(`${API_ROOT}/conversations/${active._id}/attachments/${attachmentId}/status`, { accessToken });
      if (!response?.success) throw new Error(response?.message || "Unable to check attachment status.");
      setStagedAttachments((current) => current.map((item) => item.id === attachmentId ? response.data : item));
    } catch (err) { setError(err.message || "Unable to check attachment status."); }
  }, [accessToken, active]);

  const updateScannerAvailability = useCallback((available) => {
    setAttachmentScannerAvailable(available);
    const previous = previousScannerAvailability.current;
    previousScannerAvailability.current = available;
    if (previous === available) return;
    if (available === false) {
      setScannerToast({ type: "warning", title: "Security scanning paused", message: "The security scanner is temporarily unavailable. Your attachment is safe and sending will remain disabled until scanning resumes." });
    } else if (previous === false) {
      setScannerToast({ type: "success", title: "Security scanner restored", message: "Scanning has resumed. Your pending attachment will be checked automatically." });
    }
  }, []);

  // Keep staged uploads in sync with the server-side ClamAV worker. Stop
  // polling as soon as every staged file has a terminal scan result.
  useEffect(() => {
    if (!active || !stagedAttachments.some((item) => ["pending", "scanning"].includes(item.scanStatus))) return undefined;
    const pendingIds = stagedAttachments
      .filter((item) => ["pending", "scanning"].includes(item.scanStatus))
      .map((item) => item.id);
    const checkScanner = async () => {
      try {
        const response = await apiRequest(`${API_ROOT}/attachments/scanner-status`, { accessToken });
        updateScannerAvailability(response?.success ? response.data?.available === true : false);
      } catch { updateScannerAvailability(false); }
    };
    void checkScanner();
    const timer = window.setInterval(() => {
      pendingIds.forEach((attachmentId) => { void refreshAttachmentStatus(attachmentId); });
      void checkScanner();
    }, 5000);
    return () => window.clearInterval(timer);
  }, [active, stagedAttachments, refreshAttachmentStatus, accessToken, updateScannerAvailability]);

  useEffect(() => {
    if (!scannerToast) return undefined;
    const timer = window.setTimeout(() => setScannerToast(null), 7000);
    return () => window.clearTimeout(timer);
  }, [scannerToast]);

  const downloadAttachment = async (attachmentId) => {
    if (!active) return;
    try {
      const blob = await apiRequest(`${API_ROOT}/conversations/${active._id}/attachments/${attachmentId}`, { accessToken, responseType: "blob" });
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement("a"); anchor.href = url; anchor.download = `attachment-${attachmentId}`;
      document.body.appendChild(anchor); anchor.click(); anchor.remove(); URL.revokeObjectURL(url);
    } catch (err) { setError(err.message || "Unable to download this attachment."); }
  };

  const requestExport = async (event) => {
    event.preventDefault();
    if (!active || !exportRangeStart || !exportRangeEnd) return;
    setBusy(true); setError(""); setNotice("");
    try {
      const response = await apiRequest(`${API_ROOT}/conversations/${active._id}/exports`, { method: "POST", accessToken, body: { rangeStart: new Date(exportRangeStart + "T00:00:00.000Z").toISOString(), rangeEnd: new Date(exportRangeEnd + "T23:59:59.999Z").toISOString() } });
      if (!response?.success) throw new Error(response?.message || "Unable to request this export.");
      setNotice("Export requested. Refresh the export list to check when it is ready.");
      await loadExports(active._id);
    } catch (err) { setError(err.message || "Unable to request this export."); }
    finally { setBusy(false); }
  };

  const downloadExport = async (exportId) => {
    if (!active) return;
    try {
      const blob = await apiRequest(`${API_ROOT}/conversations/${active._id}/exports/${exportId}/download`, { accessToken, responseType: "blob" });
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement("a"); anchor.href = url; anchor.download = `conversation-export-${exportId}.jsonl`;
      document.body.appendChild(anchor); anchor.click(); anchor.remove(); URL.revokeObjectURL(url);
    } catch (err) { setError(err.message || "Unable to download this export."); }
  };

  const saveClassGroupPolicy = async () => {
    setSavingAttachmentPolicy(true); setError(""); setNotice("");
    try {
      const response = await apiRequest(`${API_ROOT}/policy/class-groups`, { method: "PATCH", accessToken, body: { enabled: classGroupMessagingEnabled } });
      if (!response?.success) throw new Error(response?.message || "Unable to update class messaging policy.");
      setNotice(classGroupMessagingEnabled ? "Class and section messaging enabled." : "Class and section messaging disabled.");
    } catch (err) { setError(err.message || "Unable to update class messaging policy."); }
    finally { setSavingAttachmentPolicy(false); }
  };

  const classAudienceLabel = (value) => {
    if (!value) return "";
    const [contextType, contextId] = value.split(":");
    const selected = assignedStudentGroups.find((group) => contextType === "section"
      ? idOf(group.sectionId) === contextId
      : group.canTargetWholeClass && idOf(group.classId) === contextId);
    return selected ? `${selected.className}${contextType === "section" ? ` · Section ${selected.sectionName}` : " · All sections"}` : "";
  };

  const createClassMessage = async (event) => {
    event.preventDefault();
    if (!classMessageTitle.trim() || !classMessageAudience) return;
    const [contextType, contextId] = classMessageAudience.split(":");
    setSavingClassMessage(true); setError(""); setNotice("");
    try {
      const response = await apiRequest(`${API_ROOT}/groups`, { method: "POST", accessToken, body: { type: "class_group", title: classMessageTitle.trim(), description: "", memberIds: [], contextType, contextId, deliveryMode: classMessageMode } });
      if (!response?.success) throw new Error(response?.message || "Unable to create the class message.");
      const conversationId = response.data?.conversation?._id;
      if (!conversationId) throw new Error("The class conversation was created without a conversation ID.");
      const messageResponse = await apiRequest(`${API_ROOT}/conversations/${conversationId}/messages`, {
        method: "POST", accessToken, body: { body: classMessageBody.trim() },
      });
      if (!messageResponse?.success) throw new Error(messageResponse?.message || "The audience was created, but the opening message could not be sent.");
      setClassMessageTitle(""); setClassMessageBody(""); setClassMessageAudience("");
      setNotice(`Message sent to ${response.data?.audienceCount ?? "the selected"} active student accounts.`);
      await loadWorkspace();
    } catch (err) { setError(err.message || "Unable to create the class message."); }
    finally { setSavingClassMessage(false); }
  };

  const createGroup = async (event) => {
    event.preventDefault();
    if (!groupTitle.trim()) return;
    setBusy(true); setError(""); setNotice("");
    try {
      const response = await apiRequest(`${API_ROOT}/groups`, { method: "POST", accessToken, body: { type: "staff_group", title: groupTitle.trim(), description: groupDescription.trim(), memberIds: groupMemberIds } });
      if (!response?.success) throw new Error(response?.message || "Unable to create this group.");
      setGroupTitle(""); setGroupDescription(""); setGroupMemberIds([]);
      setNotice("Group created. Invitations have been sent to the selected colleagues.");
      await loadWorkspace();
    } catch (err) { setError(err.message || "Unable to create this group."); }
    finally { setBusy(false); }
  };

  const changeMember = async (targetUserId, action) => {
    if (!active) return;
    setBusy(true); setError(""); setNotice("");
    try {
      const response = await apiRequest(`${API_ROOT}/groups/${active._id}/members`, { method: "PATCH", accessToken, body: { targetUserId, action } });
      if (!response?.success) throw new Error(response?.message || "Unable to update group membership.");
      setNotice("Group membership updated.");
      await loadGroupMembers(active._id);
      await loadWorkspace();
    } catch (err) { setError(err.message || "Unable to update group membership."); }
    finally { setBusy(false); }
  };

  const sendReply = async (event) => {
    event.preventDefault();
    if (!active || (!reply.trim() && !stagedAttachments.length)) return;
    if (stagedAttachments.some((item) => item.scanStatus !== "clean")) { setError("Check each attachment security scan before sending."); return; }
    setBusy(true);
    setError("");
    try {
      const response = await apiRequest(`${API_ROOT}/conversations/${active._id}/messages`, {
        method: "POST", accessToken, body: { body: reply.trim() || "Attachment", ...(stagedAttachments.length ? { attachmentIds: stagedAttachments.map((item) => item.id) } : {}) },
      });
      if (!response?.success) throw new Error(response?.message || "Unable to send this message.");
      setMessages((current) => [...current, response.data]);
      setReply("");
      setStagedAttachments([]);
      await loadWorkspace();
    } catch (err) {
      setError(err.message || "Unable to send this message.");
    } finally {
      setBusy(false);
    }
  };

  const activeStudentName = useMemo(() => {
    if (!active?.contextId) return "";
    const selected = contacts.flatMap((contact) => contact.students || [])
      .find((student) => idOf(student._id) === idOf(active.contextId));
    return selected ? displayName(selected) : "Linked student";
  }, [active, contacts]);

  const saveAttachmentPolicy = async () => {
    if (user?.role !== "school_admin" || !attachmentPolicy || savingAttachmentPolicy) return;
    setSavingAttachmentPolicy(true);
    setError("");
    setNotice("");
    try {
      const response = await apiRequest(`${API_ROOT}/policy/attachments`, {
        method: "PATCH", accessToken,
        body: { rolePermissions: attachmentPolicy.attachmentRolePermissions, conversationTypePermissions: attachmentPolicy.attachmentConversationTypePermissions },
      });
      if (!response?.success) throw new Error(response?.message || "Unable to save attachment policy.");
      setAttachmentPolicy(response.data);
      setNotice("Role-wise attachment permissions saved. ClamAV scanning remains mandatory for every permitted upload.");
    } catch (err) {
      setError(err.message || "Unable to save attachment policy.");
    } finally {
      setSavingAttachmentPolicy(false);
    }
  };

  const startableContacts = contacts.filter((contact) => contact.role !== "platform_admin" && idOf(contact.userId));
  const staffGroupContacts = startableContacts.filter((contact) => ["school_admin","principal","teacher","accountant","librarian","transport_manager"].includes(contact.role));
  const filteredStaffGroupContacts = staffGroupContacts.filter((contact) => {
    const query = staffGroupSearch.trim().toLocaleLowerCase();
    return !query || [displayName(contact), roleLabel(contact.role)].some((value) => value.toLocaleLowerCase().includes(query));
  });
  const visibleConversations = activeSection === "groups"
    ? conversations.filter((item) => GROUP_CONVERSATION_TYPES.has(item.type))
    : activeSection === "private"
      ? conversations.filter((item) => !GROUP_CONVERSATION_TYPES.has(item.type))
      : conversations;
  return <section className={"messaging-workspace" + (mode === "student" ? " messaging-workspace-student" : "")}>
    <header className="messaging-heading"><div><span>{mode === "parent" ? "FAMILY PORTAL" : mode === "student" ? "STUDENT PORTAL" : "SCHOOL WORKSPACE"}</span><h2>{mode === "teacher" && activeSection === "groups" ? "Class groups & announcements" : "School Communications"}</h2><p>{mode === "parent" ? "Private conversations with teachers currently assigned to your child's class." : mode === "student" ? "Private messages with teachers and school leaders permitted by your school." : "Private messages, group conversations, and school-wide or class announcements."}</p></div><div className="messaging-heading-actions">{mode === "student" && <button type="button" onClick={() => setShowRecipientBrowser((value) => !value)}>{showRecipientBrowser ? "Close new message" : "New message"}</button>}<button type="button" onClick={() => void loadWorkspace()}>Refresh</button></div></header>
    {mode === "admin" && section === "all" && <nav className="messaging-workspace-tabs" aria-label="Communications sections">
       <button type="button" className={activeSection === "private" ? "active" : ""} aria-pressed={activeSection === "private"} onClick={() => setActiveSection("private")}>Private conversations</button>
       <button type="button" className={activeSection === "groups" ? "active" : ""} aria-pressed={activeSection === "groups"} onClick={() => setActiveSection("groups")}>Groups</button>
       <button type="button" className={activeSection === "oversight" ? "active" : ""} aria-pressed={activeSection === "oversight"} onClick={() => setActiveSection("oversight")}>Oversight</button>
     </nav>}
     {error && <p className="messaging-error" role="alert">{error}</p>}
    {notice && <p className="messaging-notice" role="status">{notice}</p>}
    {scannerToast && <div className={`messaging-scanner-toast ${scannerToast.type}`} role={scannerToast.type === "warning" ? "alert" : "status"} aria-live={scannerToast.type === "warning" ? "assertive" : "polite"}>
      <span className="messaging-scanner-toast-icon" aria-hidden="true">{scannerToast.type === "warning" ? "!" : "✓"}</span>
      <span className="messaging-scanner-toast-copy"><strong>{scannerToast.title}</strong><span>{scannerToast.message}</span></span>
      <button type="button" aria-label="Dismiss notification" onClick={() => setScannerToast(null)}>×</button>
    </div>}
    {mode === "admin" && activeSection === "groups" && user?.role === "school_admin" && attachmentPolicy && <section className="messaging-attachment-policy" aria-label="Class messaging settings">
      <div><span className="messaging-recipient-eyebrow">SCHOOL ADMINISTRATOR CONTROL</span><h3>Class and section messaging</h3>
        <p>Allow teachers to message their assigned classes and sections. Recipients are resolved from active enrollments and active student accounts.</p>
        <label><input type="checkbox" checked={classGroupMessagingEnabled} onChange={(event) => setClassGroupMessagingEnabled(event.target.checked)} /> Enable class and section messaging</label>
        <div className="messaging-actions"><button type="button" disabled={savingAttachmentPolicy} onClick={() => void saveClassGroupPolicy()}>{savingAttachmentPolicy ? "Saving…" : "Save class messaging policy"}</button></div>
      </div>
    </section>}
    {mode === "admin" && activeSection === "groups" && user?.role === "school_admin" && attachmentPolicy && <section className="messaging-attachment-policy" aria-label="Attachment security settings">
      <div><span className="messaging-recipient-eyebrow">SCHOOL ADMINISTRATOR CONTROL</span><h3>Attachments &amp; security</h3>
        <p>Choose which school roles may upload PDF and image attachments, then restrict the conversation types where uploads are allowed. Both permissions must be enabled to send a file; these permissions control sending only; recipients can still read clean attachments in conversations they are authorized to access.</p>
        <p className="messaging-attachment-policy-security">ClamAV scanning is mandatory for every upload. Files remain unavailable until the scan reports Clean. If the scanner is unavailable, uploads stay pending and cannot be sent.</p>
      </div>
      <fieldset className="messaging-attachment-role-grid"><legend>Who can upload attachments?</legend>
        {ATTACHMENT_ROLE_OPTIONS.map(([role, label]) => <label key={role}><input type="checkbox" checked={attachmentPolicy.attachmentRolePermissions?.[role] === true} onChange={(event) => setAttachmentPolicy((current) => ({ ...current, attachmentRolePermissions: { ...current.attachmentRolePermissions, [role]: event.target.checked } }))} /><span>{label}</span></label>)}
      </fieldset>
      <div className="messaging-actions"><span>{ATTACHMENT_ROLE_OPTIONS.filter(([role]) => attachmentPolicy.attachmentRolePermissions?.[role] === true).length} of {ATTACHMENT_ROLE_OPTIONS.length} roles permitted</span></div>
      <fieldset className="messaging-attachment-role-grid"><legend>Where can permitted roles attach files?</legend>
        {ATTACHMENT_CONVERSATION_OPTIONS.map(([type, label]) => <label key={type}><input type="checkbox" checked={attachmentPolicy.attachmentConversationTypePermissions?.[type] === true} onChange={(event) => setAttachmentPolicy((current) => ({ ...current, attachmentConversationTypePermissions: { ...current.attachmentConversationTypePermissions, [type]: event.target.checked } }))} /><span>{label}</span></label>)}
      </fieldset>
      <div className="messaging-actions"><span>{ATTACHMENT_CONVERSATION_OPTIONS.filter(([type]) => attachmentPolicy.attachmentConversationTypePermissions?.[type] === true).length} of {ATTACHMENT_CONVERSATION_OPTIONS.length} conversation types permitted</span><button type="button" disabled={savingAttachmentPolicy} onClick={() => void saveAttachmentPolicy()}>{savingAttachmentPolicy ? "Saving…" : "Save attachment permissions"}</button></div>
    </section>}
    {mode === "admin" && activeSection === "oversight" && <section className="messaging-oversight-table"><h3>Communication oversight</h3><p>Parent–teacher metadata only. Private message contents are not available through oversight.</p>{loading ? <p className="messaging-empty">Loading communication metadata…</p> : oversight.length === 0 ? <p className="messaging-empty">No parent–teacher conversations have been started.</p> : <table><thead><tr><th>Student</th><th>Parent</th><th>Teacher</th><th>Status</th><th>Last activity</th><th>Unread</th></tr></thead><tbody>{oversight.map((item) => <tr key={item._id}><td>{oversightDisplayName(item.studentId, "Student record unavailable", item.studentId?.admissionNumber)}</td><td>{displayName(item.parentUserId) !== "School user" ? displayName(item.parentUserId) : displayName(item.guardianId, "Parent account unavailable")}</td><td>{displayName(item.teacherUserId, "Teacher account unavailable")}</td><td>{item.status}</td><td>{dateTime(item.lastMessageAt || item.updatedAt)}</td><td>{(item.parentUnreadCount || 0) + (item.teacherUnreadCount || 0)}</td></tr>)}</tbody></table>}</section>}
    {activeSection === "groups" && invitations.length > 0 && <section className="messaging-invitations"><h3>Group invitations</h3><div className="messaging-invitation-grid">{invitations.map((item) => <article key={idOf(item.conversationId?._id)}><div><strong>{item.conversationId?.title || "School group"}</strong><span>{roleLabel(item.conversationId?.type)} · Invited {dateTime(item.createdAt)}</span></div><div className="messaging-actions"><button type="button" disabled={busy} onClick={() => void respondToInvitation(idOf(item.conversationId?._id), true)}>Accept</button><button type="button" className="secondary" disabled={busy} onClick={() => void respondToInvitation(idOf(item.conversationId?._id), false)}>Decline</button></div></article>)}</div></section>}
    {activeSection === "groups" && !["parent", "student"].includes(mode) && staffGroupContacts.length > 0 && <section className="messaging-group-section messaging-staff-groups">
      <div className="messaging-recipient-heading"><div><h3>Staff groups</h3><p>Create discussion groups for colleagues, departments and committees. Invite school staff by role.</p></div></div>
      <form className="messaging-group-create" onSubmit={createGroup}>
      <h3>Create a staff group</h3>
      <label>Group name<input required maxLength={160} value={groupTitle} onChange={(event) => setGroupTitle(event.target.value)} placeholder="e.g. Academic coordination" /></label>
      <label>Description<textarea rows="2" maxLength={1000} value={groupDescription} onChange={(event) => setGroupDescription(event.target.value)} placeholder="Optional group purpose" /></label>
      <details className="messaging-group-invite-details">
        <summary>Invite colleagues <span>{groupMemberIds.length} selected of {staffGroupContacts.length}</span></summary>
        <label className="messaging-group-invite-search"><span className="sr-only">Search colleagues</span><input type="search" value={staffGroupSearch} onChange={(event) => setStaffGroupSearch(event.target.value)} placeholder="Search by name or role…" /></label>
        <div className="messaging-group-invite-nodes" role="group" aria-label="Colleagues to invite">
          {filteredStaffGroupContacts.length ? filteredStaffGroupContacts.map((contact) => <label className="messaging-group-invite-node" key={idOf(contact.userId)}>
            <input type="checkbox" checked={groupMemberIds.includes(idOf(contact.userId))} onChange={(event) => setGroupMemberIds((current) => event.target.checked ? [...current, idOf(contact.userId)] : current.filter((id) => id !== idOf(contact.userId)))} />
            <span className="messaging-group-invite-node-avatar" aria-hidden="true">{displayName(contact).split(/\\s+/).map((part) => part[0]).filter(Boolean).slice(0,2).join("").toUpperCase()}</span>
            <span className="messaging-group-invite-node-copy"><strong>{displayName(contact)}</strong><small>{roleLabel(contact.role)}</small></span>
          </label>) : <p className="messaging-group-invite-empty">No colleagues match that search.</p>}
        </div>
      </details>
      <button type="submit" disabled={busy || !groupTitle.trim()}>Create staff group and invite</button>
      </form>
    </section>}
    {mode === "teacher" && activeSection === "groups" && !classGroupMessagingEnabled && <section className="messaging-attachment-policy" aria-label="Class group availability"><h3>Class groups are not enabled</h3><p>Ask your school administrator to enable Class and section messaging in School Communications settings.</p></section>}
    {mode === "teacher" && activeSection === "groups" && classGroupMessagingEnabled && assignedStudentGroups.length === 0 && <section className="messaging-attachment-policy" aria-label="Class group availability"><h3>No assigned class audiences found</h3><p>Your active teaching assignments must be linked to an active class and section before you can create a class group. Refresh after your school administrator updates your assignments.</p></section>}
    {mode === "teacher" && activeSection === "groups" && classGroupMessagingEnabled && assignedStudentGroups.length > 0 && <form className="messaging-group-create" onSubmit={createClassMessage}>
      <div className="messaging-recipient-heading"><div><h3>Class &amp; section groups</h3><p>Create a group for all sections of an assigned class or for one specific section.</p></div></div>
      <h3>Send a class message</h3>
      <p>Only active students with active student accounts are included.</p>
      <label>Message title<input required maxLength={160} value={classMessageTitle} onChange={(event) => setClassMessageTitle(event.target.value)} placeholder="e.g. Class 2 homework update" /></label>
      <label>Message<textarea required rows="3" maxLength={5000} value={classMessageBody} onChange={(event) => setClassMessageBody(event.target.value)} placeholder="Write the message for this class or section…" /></label>
      <label>Audience<select required value={classMessageAudience} onChange={(event) => { const value = event.target.value; setClassMessageAudience(value); const label = classAudienceLabel(value); if (label) setClassMessageTitle(label); }}><option value="">Select class or section</option>
        {[...new Map(assignedStudentGroups.filter((group) => group.canTargetWholeClass).map((group) => [idOf(group.classId), group])).values()].map((group) => <option key={"class:"+idOf(group.classId)} value={"class:"+idOf(group.classId)}>{group.className} · All sections</option>)}
        {assignedStudentGroups.filter((group) => group.sectionId).map((group) => <option key={"section:"+idOf(group.sectionId)} value={"section:"+idOf(group.sectionId)}>{group.className} · Section {group.sectionName}</option>)}
      </select></label>
      <label>Message type<select value={classMessageMode} onChange={(event) => setClassMessageMode(event.target.value)}><option value="announcement">Announcement · teacher posts only</option><option value="discussion">Discussion · students can reply</option></select></label>
      <button type="submit" disabled={savingClassMessage || !classMessageTitle.trim() || !classMessageBody.trim() || !classMessageAudience}>{savingClassMessage ? "Creating…" : "Create class message"}</button>
    </form>}
    {activeSection !== "groups" && activeSection !== "oversight" && (startableContacts.length > 0 || assignedStudentGroups.length > 0) && (mode !== "student" || showRecipientBrowser) && <section className="messaging-recipient-workspace">
      <div className="messaging-recipient-heading"><div><h3>Start a private message</h3><p>Browse recipients by student or staff category. Select one person to open a private conversation.</p></div></div>
      <div className="messaging-recipient-browser">
        <MessagingRecipientTree
          contacts={startableContacts}
          assignedStudentGroups={assignedStudentGroups}
          mode={mode}
          selectedRecipientId={selectedRecipientId}
          onSelect={(contact, studentId = "") => {
            setSelectedRecipientId(idOf(contact.userId));
            setSelectedRecipientStudentId(studentId);
          }}
        />
        <div className="messaging-recipient-compose">
          {!selectedRecipientId || !contactById.get(selectedRecipientId) ? <div className="messaging-empty"><h3>Select a recipient</h3><p>Choose a person from the folder tree to compose a private message.</p></div> : (() => {
            const selected = contactById.get(selectedRecipientId);
            const userId = idOf(selected.userId);
            const studentIds = selected.studentIds || [];
            const students = selected.students || [];
            return <>
              <div><span className="messaging-recipient-eyebrow">NEW PRIVATE MESSAGE</span><h4>{displayName(selected)}</h4><p>{roleLabel(selected.role)}{selectedRecipientStudentId ? " · Regarding " + displayName((selected.students || []).find((student) => idOf(student._id) === selectedRecipientStudentId) || { name: "selected student" }) : ""}</p></div>
              {studentIds.length > 0 && (mode === "parent" || selected.role === "parent" || selected.role === "student") && <label className="messaging-recipient-context">{mode === "parent" ? "About which child?" : "Regarding which student?"}
                <select value={studentSelections[userId] || selectedRecipientStudentId || studentIds[0]} onChange={(event) => setStudentSelections((current) => ({ ...current, [userId]: event.target.value }))}>
                  {studentIds.map((studentId, index) => {
                    const student = students.find((item) => idOf(item._id) === idOf(studentId));
                    return <option key={studentId} value={studentId}>{displayName(student) === "School user" ? `Linked student ${index + 1}` : displayName(student)}</option>;
                  })}
                </select>
              </label>}
              <label className="messaging-recipient-message">Message<textarea rows="6" maxLength="5000" value={firstMessages[userId] || ""} onChange={(event) => setFirstMessages((current) => ({ ...current, [userId]: event.target.value }))} placeholder="Write your message…" /></label>
              <div className="messaging-recipient-compose-actions"><button type="button" className="messaging-recipient-clear" onClick={() => { setSelectedRecipientId(""); setSelectedRecipientStudentId(""); }}>Cancel</button><button type="button" disabled={busy || !(firstMessages[userId] || "").trim()} onClick={() => void startConversation(selected)}>{busy ? "Sending…" : "Send message"}</button></div>
            </>;
          })()}
        </div>
      </div>
    </section>}
    {activeSection !== "oversight" && <div className="messaging-layout">
      <aside className="messaging-list"><h3>{mode === "student" ? "Your conversations" : activeSection === "groups" ? "Group inbox" : activeSection === "private" ? "Private message inbox" : "Conversations"}</h3>{loading ? <p>Loading…</p> : visibleConversations.length === 0 ? <p>{activeSection === "groups" ? "No groups yet." : "No private conversations yet."}</p> : visibleConversations.map((item) => {
        const unread = item.lastMessageId && idOf(item.membership?.lastReadMessageId) !== idOf(item.lastMessageId);
        const label = conversationTitle(item, idOf(item.membership?.userId), contacts);
        return <button type="button" className={"messaging-conversation" + (active?._id === item._id ? " selected" : "")} key={item._id} onClick={() => void openConversation(item)}>
          <strong>{label}</strong><span>{item.type ? roleLabel(item.type) : "Conversation"}{item.contextType === "student" ? " · Student context" : ""}</span>
          <small>{item.lastMessagePreview || "Conversation started"} · {dateTime(item.lastMessageAt || item.updatedAt)}</small>{unread && <em>Unread</em>}
        </button>;
      })}</aside>
      <div className="messaging-thread">{!active ? <div className="messaging-empty"><h3>Select a conversation</h3><p>Choose a conversation to read and reply.</p></div> : <>
        <header><div><h3>{conversationTitle(active, myUserId, contacts)}</h3><p>{activeStudentName ? `Regarding ${activeStudentName}` : roleLabel(active.type)}</p></div></header>
        {["staff_group", "class_group"].includes(active.type) && <section className="messaging-group-members"><h4>Group members</h4>
          {groupMembers.map((member) => <div key={idOf(member.userId?._id)}><span>{displayName(member.userId)} · {roleLabel(member.roleAtJoin)} · {member.memberType} · {member.status}</span>
            {member.status === "active" && idOf(member.userId?._id) !== myUserId && ["owner","moderator"].includes(active.membership?.memberType) && <div className="messaging-actions">
              {active.membership?.memberType === "owner" && member.memberType === "member" && <button type="button" disabled={busy} onClick={() => void changeMember(idOf(member.userId?._id), "promote")}>Make moderator</button>}
              {active.membership?.memberType === "owner" && member.memberType === "moderator" && <button type="button" disabled={busy} onClick={() => void changeMember(idOf(member.userId?._id), "demote")}>Remove moderator</button>}
              {active.membership?.memberType === "owner" && member.memberType !== "owner" && <button type="button" disabled={busy} onClick={() => void changeMember(idOf(member.userId?._id), "transfer_ownership")}>Transfer ownership</button>}
              <button type="button" className="secondary" disabled={busy} onClick={() => void changeMember(idOf(member.userId?._id), "remove")}>Remove</button>
            </div>}</div>)}
          <button type="button" className="secondary" disabled={busy || active.membership?.memberType === "owner"} onClick={() => void changeMember(myUserId, "leave")}>Leave group</button>
        </section>}
        <div className="messaging-message-list">{messages.map((item) => <article key={item._id} className={"messaging-message" + (idOf(item.senderUserId) === myUserId ? " own" : "")}>
          <p>{item.deleted ? "This message was deleted." : item.body}</p>
          {(item.attachmentIds || []).map((attachmentId) => <button className="messaging-file-link" type="button" key={attachmentId} onClick={() => void downloadAttachment(idOf(attachmentId))}>Download attachment</button>)}
          <small>{roleLabel(item.senderRole)} · {dateTime(item.createdAt)}{item.status === "edited" ? " · Edited" : ""}</small>
        </article>)}</div>
        {active.status === "open" && (!active.settings?.onlyAdminsCanPost || ["owner", "moderator"].includes(active.membership?.memberType)) ? <form className="messaging-reply" onSubmit={sendReply}>
          <textarea rows="3" maxLength="5000" value={reply} onChange={(event) => setReply(event.target.value)} placeholder="Write a message…" />
          {canUploadAttachments && attachmentConversationTypePermissions[active.type] === true ? <label className="messaging-attach">Attach PDF or image<input type="file" accept="application/pdf,image/jpeg,image/png" disabled={busy} onChange={(event) => { const file = event.target.files?.[0]; if (file) void uploadAttachment(file); event.target.value = ""; }} /></label> : <p className="messaging-attachment-restricted" role="note">File uploads are disabled for your role or this conversation type by school policy. You can still receive and open clean attachments shared in conversations.</p>}
          {stagedAttachments.some((item) => ["pending", "scanning"].includes(item.scanStatus)) && attachmentScannerAvailable === false && <div className="messaging-scanner-inline" role="status"><span className="messaging-scanner-pulse" aria-hidden="true" /><span><strong>Awaiting security scan</strong><small>Scanner unavailable · attachment held safely · automatic retry active</small></span></div>}
          {stagedAttachments.length > 0 && <div className="messaging-staged-files">{stagedAttachments.map((item) => <div key={item.id}><span>{item.originalName} · {item.scanStatus === "clean" ? "Clean" : item.scanStatus === "rejected" ? "Rejected by security scan" : item.scanStatus === "scanning" ? "Scanning…" : "Pending scan · checking automatically"}</span>{item.scanStatus !== "clean" && item.scanStatus !== "rejected" && <button type="button" disabled={busy} onClick={() => void refreshAttachmentStatus(item.id)}>Check scan</button>}</div>)}</div>}
          <button type="submit" disabled={busy || (!reply.trim() && !stagedAttachments.length) || stagedAttachments.some((item) => item.scanStatus !== "clean")}>{busy ? "Sending…" : "Send"}</button>
        </form> : active.status === "open" ? <p className="messaging-closed">This is a teacher-only announcement. You can read messages, but only the group owner or a moderator can post.</p> : <p className="messaging-closed">This conversation is closed.</p>}
        <section className="messaging-exports"><div className="messaging-exports-heading"><h4>Conversation export</h4><button type="button" disabled={busy} onClick={() => void loadExports(active._id)}>Refresh exports</button></div>
          <form onSubmit={requestExport}><label>From<input type="date" required value={exportRangeStart} onChange={(event) => setExportRangeStart(event.target.value)} /></label><label>To<input type="date" required value={exportRangeEnd} onChange={(event) => setExportRangeEnd(event.target.value)} /></label><button type="submit" disabled={busy || !exportRangeStart || !exportRangeEnd}>Request export</button></form>
          {exportJobs.map((job) => <div className="messaging-export-job" key={job._id}><span>{dateTime(job.rangeStart)} – {dateTime(job.rangeEnd)} · {job.status}{job.recordCount != null ? " · " + job.recordCount + " messages" : ""}</span>{job.status === "completed" && <button type="button" onClick={() => void downloadExport(idOf(job._id))}>Download JSONL</button>}</div>)}
        </section>
      </>}</div>
    </div>}
  </section>;
}
