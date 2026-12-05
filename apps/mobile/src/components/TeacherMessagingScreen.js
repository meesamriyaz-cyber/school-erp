import { useCallback, useEffect, useMemo, useState } from "react";
import { ActivityIndicator, StyleSheet, Text, TextInput, TouchableOpacity, View } from "react-native";
import { apiRequest } from "../services/apiClient";
import { useTheme } from "../theme/ThemeProvider";
import { radius, spacing } from "../theme/tokens";

const personName = (person) => [person?.firstName, person?.lastName].filter(Boolean).join(" ") || "School user";
const dateTime = (value) => value ? new Date(value).toLocaleString("en-IN", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" }) : "";

export function TeacherMessagingScreen() {
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const [conversations, setConversations] = useState([]);
  const [contacts, setContacts] = useState([]);
  const [active, setActive] = useState(null);
  const [messages, setMessages] = useState([]);
  const [reply, setReply] = useState("");
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [firstMessages, setFirstMessages] = useState({});
  const [selectedStudentIds, setSelectedStudentIds] = useState({});

  const loadConversations = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const [response, contactResponse] = await Promise.all([
        apiRequest("/messaging/unified/conversations"),
        apiRequest("/messaging/unified/contacts"),
      ]);
      if (!response?.success || !contactResponse?.success) throw new Error("Unable to load private messages.");
      setConversations(Array.isArray(response.data) ? response.data.filter((item) => !["staff_group", "class_group", "parent_group"].includes(item.type)) : []);
      setContacts(Array.isArray(contactResponse.data) ? contactResponse.data : []);
    } catch (requestError) {
      setError(requestError?.message || "Unable to load private messages.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { loadConversations(); }, [loadConversations]);

  const openConversation = async (conversation) => {
    setActive(conversation);
    setMessages([]);
    setError("");
    try {
      const response = await apiRequest(`/messaging/unified/conversations/${conversation._id}/messages`);
      if (!response?.success) throw new Error("Unable to load this conversation.");
      setMessages(Array.isArray(response.data) ? response.data : []);
      await apiRequest(`/messaging/unified/conversations/${conversation._id}/read`, { method: "PATCH" });
      setConversations((current) => current.map((item) => item._id === conversation._id
        ? { ...item, teacherUnreadCount: 0 } : item));
    } catch (requestError) {
      setError(requestError?.message || "Unable to open this conversation.");
    }
  };

  const startConversation = async (contact) => {
    const userId = String(contact.userId?._id || contact.userId || "");
    const body = (firstMessages[userId] || "").trim();
    if (!userId || !body) return;
    const linkedIds = (contact.studentIds || contact.students?.map((student) => student._id) || []).map(String);
    const studentId = contact.role === "parent"
      ? String(selectedStudentIds[userId] || (linkedIds.length === 1 ? linkedIds[0] : ""))
      : "";
    if (contact.role === "parent" && !studentId) {
      setError(linkedIds.length > 1 ? "Select which student this parent conversation concerns." : "A linked student is required for a parent conversation.");
      return;
    }
    setBusy(true); setError(""); setNotice("");
    try {
      const created = await apiRequest("/messaging/unified/conversations", {
        method: "POST",
        body: { recipientUserId: userId, recipientRole: contact.role, ...(studentId ? { studentId } : {}) },
      });
      if (!created?.success || !created.data?.conversation) throw new Error(created?.message || "Unable to start this private conversation.");
      const conversation = created.data.conversation;
      const sent = await apiRequest(`/messaging/unified/conversations/${conversation._id}/messages`, {
        method: "POST", body: { body },
      });
      if (!sent?.success) throw new Error(sent?.message || "Conversation created, but the message could not be sent.");
      setFirstMessages((current) => ({ ...current, [userId]: "" }));
      setNotice("Private message sent.");
      await loadConversations();
      await openConversation(conversation);
    } catch (requestError) {
      setError(requestError?.message || "Unable to start this private conversation.");
    } finally { setBusy(false); }
  };

  const sendReply = async () => {
    if (!active || !reply.trim() || active.status !== "open") return;
    setBusy(true);
    setError("");
    try {
      const response = await apiRequest(`/messaging/unified/conversations/${active._id}/messages`, {
        method: "POST",
        body: { body: reply.trim() },
      });
      if (!response?.success) throw new Error("Unable to send your reply.");
      setMessages((current) => [...current, response.data]);
      setReply("");
      await loadConversations();
    } catch (requestError) {
      setError(requestError?.message || "Unable to send your reply.");
    } finally {
      setBusy(false);
    }
  };


  return <View style={styles.container}>
    <View style={styles.heading}>
      <Text style={styles.title}>Private messages</Text>
      <Text style={styles.subtitle}>Private one-to-one conversations with parents and eligible school colleagues.</Text>
      <TouchableOpacity onPress={loadConversations} style={styles.refresh}><Text style={styles.refreshText}>Refresh inbox</Text></TouchableOpacity>
    </View>
    {error ? <Text accessibilityRole="alert" style={styles.error}>{error}</Text> : null}
    <View style={styles.panel}>
      <Text style={styles.panelTitle}>Start a private message</Text>
      {contacts.filter((contact) => contact.role !== "platform_admin").map((contact) => {
        const userId = String(contact.userId?._id || contact.userId || "");
        return <View key={userId} style={styles.conversation}>
          <Text style={styles.person}>{personName(contact)} · {String(contact.role || "staff").replaceAll("_", " ")}</Text>
          {contact.role === "parent" && (contact.students || []).length > 1 ? <View style={styles.conversation}><Text style={styles.muted}>Select the student this conversation concerns</Text>{contact.students.map((student) => <TouchableOpacity key={student._id} onPress={() => setSelectedStudentIds((current) => ({ ...current, [userId]: String(student._id) }))} style={[styles.secondary, String(selectedStudentIds[userId] || "") === String(student._id) && styles.conversationActive]}><Text style={styles.secondaryText}>{personName(student)}</Text></TouchableOpacity>)}</View> : null}
          <TextInput value={firstMessages[userId] || ""} onChangeText={(value) => setFirstMessages((current) => ({ ...current, [userId]: value }))} placeholder="Write a private message…" multiline maxLength={5000} style={styles.input}/>
          <TouchableOpacity disabled={busy || !(firstMessages[userId] || "").trim()} onPress={() => startConversation(contact)} style={[styles.primary, (busy || !(firstMessages[userId] || "").trim()) && styles.disabled]}><Text style={styles.primaryText}>Send private message</Text></TouchableOpacity>
        </View>;
      })}
      {!contacts.length ? <Text style={styles.muted}>No eligible recipients are currently available.</Text> : null}
    </View>
    {notice ? <Text accessibilityRole="status" style={styles.notice}>{notice}</Text> : null}
    <View style={styles.panel}>
      <Text style={styles.panelTitle}>Private inbox</Text>
      {loading ? <ActivityIndicator color={colors.primary}/> : conversations.length ? conversations.map((item) => <TouchableOpacity key={item._id} onPress={() => openConversation(item)} style={[styles.conversation, active?._id === item._id && styles.conversationActive]}>
        <View style={styles.conversationTop}><Text style={styles.person}>{personName(item.counterpart || contacts.find((contact) => String(contact.userId?._id || contact.userId) === String(item.parentUserId || item.counterpartUserId)) || { firstName: item.type === "staff_direct" ? "School colleague" : "Parent" })}</Text><Text style={styles.muted}>{item.status}</Text></View>
        {item.type === "parent_teacher" ? <Text style={styles.muted}>Regarding {personName(contacts.flatMap((contact) => contact.students || []).find((student) => String(student._id) === String(item.studentId)))}</Text> : null}
        <Text numberOfLines={2} style={styles.preview}>{item.lastMessagePreview || "Conversation started"} · {dateTime(item.lastMessageAt)}</Text>
        {Number(item.teacherUnreadCount) > 0 ? <Text style={styles.unread}>{item.teacherUnreadCount} unread</Text> : null}
      </TouchableOpacity>) : <Text style={styles.muted}>No parent conversations yet.</Text>}
    </View>
    {active ? <View style={styles.panel}>
      <View style={styles.conversationTop}><View style={{flex:1}}><Text style={styles.panelTitle}>{personName(active.counterpart || contacts.find((contact) => String(contact.userId?._id || contact.userId) === String(active.parentUserId || active.counterpartUserId)) || { firstName: active.type === "staff_direct" ? "School colleague" : "Parent" })}</Text><Text style={styles.muted}>Regarding {personName(contacts.flatMap((contact) => contact.students || []).find((student) => String(student._id) === String(active.studentId)))}</Text></View>
        {null}
      </View>
      {messages.length ? messages.map((item) => <View key={item._id} style={[styles.message, String(item.senderUserId) === String(active.membership?.userId?._id || active.membership?.userId) && styles.ownMessage]}>
        <Text style={styles.messageBody}>{item.body}</Text>
        <Text style={styles.messageMeta}>{item.senderRole === "teacher" ? "You" : "Parent"} · {dateTime(item.createdAt)}</Text>
      </View>) : <Text style={styles.muted}>No messages in this conversation yet.</Text>}
      {active.status === "open" ? <>
        <TextInput value={reply} onChangeText={setReply} placeholder="Write a reply…" multiline maxLength={5000} style={styles.input}/>
        <TouchableOpacity disabled={busy || !reply.trim()} onPress={sendReply} style={[styles.primary, (busy || !reply.trim()) && styles.disabled]}><Text style={styles.primaryText}>{busy ? "Sending…" : "Send reply"}</Text></TouchableOpacity>
      </> : <Text style={styles.muted}>This conversation is closed.</Text>}
    </View> : null}
  </View>;
}

const createStyles = (colors) => StyleSheet.create({
  container: { gap: spacing.md },
  heading: { gap: 6 },
  title: { color: colors.ink, fontSize: 19, fontWeight: "900" },
  subtitle: { color: colors.muted, fontSize: 12, lineHeight: 18 },
  refresh: { alignSelf: "flex-start", paddingVertical: 6 },
  refreshText: { color: colors.primary, fontWeight: "800", fontSize: 12 },
  panel: { backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border, borderRadius: radius.lg, padding: 14, gap: 12 },
  panelTitle: { color: colors.ink, fontSize: 15, fontWeight: "900" },
  person: { color: colors.ink, fontSize: 13, fontWeight: "800" },
  muted: { color: colors.muted, fontSize: 11, lineHeight: 16 },
  conversation: { borderTopWidth: 1, borderTopColor: colors.border, paddingTop: 11, gap: 5 },
  conversationActive: { backgroundColor: colors.primarySoft, padding: 9, borderRadius: radius.md },
  conversationTop: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", gap: 8 },
  preview: { color: colors.ink, fontSize: 11, lineHeight: 16 },
  unread: { color: colors.primary, fontSize: 11, fontWeight: "900" },
  message: { alignSelf: "flex-start", maxWidth: "92%", backgroundColor: colors.background, borderRadius: radius.md, padding: 11, gap: 5 },
  ownMessage: { alignSelf: "flex-end", backgroundColor: colors.primarySoft },
  messageBody: { color: colors.ink, fontSize: 13, lineHeight: 19 },
  messageMeta: { color: colors.muted, fontSize: 10 },
  input: { minHeight: 44, borderWidth: 1, borderColor: colors.border, borderRadius: radius.md, padding: 11, color: colors.ink, textAlignVertical: "top" },
  primary: { backgroundColor: colors.primary, borderRadius: radius.md, padding: 12, alignItems: "center" },
  primaryText: { color: colors.white, fontSize: 12, fontWeight: "900" },
  disabled: { opacity: 0.5 },
  closeText: { color: colors.danger, fontWeight: "800", fontSize: 12 },
  error: { color: colors.danger, backgroundColor: colors.dangerSoft, padding: 10, borderRadius: radius.md, fontSize: 12 },
  notice: { color: colors.success, backgroundColor: colors.successSoft, padding: 10, borderRadius: radius.md, fontSize: 12 },
});
