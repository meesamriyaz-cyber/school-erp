import { useCallback, useEffect, useMemo, useState } from "react";
import { ActivityIndicator, ScrollView, StyleSheet, Text, TextInput, TouchableOpacity, View } from "react-native";
import { apiRequest } from "../services/apiClient";
import { useTheme } from "../theme/ThemeProvider";
import { radius, spacing } from "../theme/tokens";

const id = (value) => String(value?._id || value || "");
const dateTime = (value) => value ? new Date(value).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" }) : "";

export function StudentGroupMessagingScreen() {
  const { colors } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const [conversations, setConversations] = useState([]);
  const [active, setActive] = useState(null);
  const [messages, setMessages] = useState([]);
  const [reply, setReply] = useState("");
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const response = await apiRequest("/messaging/unified/conversations");
      if (!response?.success) throw new Error(response?.message || "Unable to load class messages.");
      setConversations((response.data || []).filter((item) => item.type === "class_group"));
    } catch (requestError) {
      setError(requestError.message || "Unable to load class messages.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { void load(); }, [load]);

  const open = async (conversation) => {
    setActive(conversation);
    setMessages([]);
    setReply("");
    setError("");
    try {
      const response = await apiRequest("/messaging/unified/conversations/" + conversation._id + "/messages");
      if (!response?.success) throw new Error(response?.message || "Unable to open this class message.");
      setMessages(response.data || []);
      await apiRequest("/messaging/unified/conversations/" + conversation._id + "/read", { method: "PATCH" });
      setConversations((current) => current.map((item) => item._id === conversation._id
        ? { ...item, membership: { ...item.membership, lastReadMessageId: response.data?.at(-1)?._id || item.lastMessageId } }
        : item));
    } catch (requestError) {
      setError(requestError.message || "Unable to open this class message.");
    }
  };

  const send = async () => {
    if (!active || !reply.trim() || active.status !== "open" || active.settings?.allowReplies === false
      || active.settings?.onlyAdminsCanPost === true) return;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const response = await apiRequest("/messaging/unified/conversations/" + active._id + "/messages", {
        method: "POST", body: { body: reply.trim() },
      });
      if (!response?.success) throw new Error(response?.message || "Unable to send your reply.");
      setMessages((current) => [...current, response.data]);
      setReply("");
      setNotice("Your reply was sent to the class group.");
      await load();
    } catch (requestError) {
      setError(requestError.message || "Unable to send your reply.");
    } finally {
      setBusy(false);
    }
  };

  const canReply = active?.status === "open" && active.settings?.allowReplies !== false
    && active.settings?.onlyAdminsCanPost !== true;

  return <View style={styles.root}>
    <View style={styles.header}>
      <Text style={styles.title}>Class messages</Text>
      <TouchableOpacity onPress={() => void load()} disabled={loading} style={styles.refresh}>
        <Text style={styles.refreshText}>{loading ? "Refreshing…" : "Refresh"}</Text>
      </TouchableOpacity>
    </View>
    <Text style={styles.subtitle}>Announcements and discussions shared by your teachers with your assigned class or section.</Text>
    {error ? <Text accessibilityRole="alert" style={styles.error}>{error}</Text> : null}
    {notice ? <Text accessibilityRole="status" style={styles.notice}>{notice}</Text> : null}
    {loading ? <ActivityIndicator color={colors.primary}/> : conversations.length ? <View style={styles.panel}>
      <Text style={styles.panelTitle}>Your class groups</Text>
      {conversations.map((conversation) => <TouchableOpacity key={id(conversation._id)}
        onPress={() => void open(conversation)} style={[styles.group, active?._id === conversation._id && styles.selected]}>
        <Text style={styles.groupTitle}>{conversation.title || "Class message"}</Text>
        <Text style={styles.meta}>{conversation.contextType === "section" ? "Section group" : "Whole-class group"} · {conversation.settings?.onlyAdminsCanPost ? "Announcement" : "Discussion"}</Text>
        <Text style={styles.preview}>{conversation.lastMessagePreview || conversation.description || "No messages yet"}</Text>
        <Text style={styles.meta}>{dateTime(conversation.lastMessageAt || conversation.updatedAt)}</Text>
      </TouchableOpacity>)}
    </View> : <View style={styles.panel}><Text style={styles.panelTitle}>No class messages yet</Text><Text style={styles.subtitle}>When a teacher shares an announcement or starts a class discussion, it will appear here.</Text></View>}
    {active ? <View style={styles.panel}>
      <Text style={styles.panelTitle}>{active.title || "Class message"}</Text>
      <Text style={styles.meta}>{active.contextType === "section" ? "Your section" : "Your class"} · {active.settings?.onlyAdminsCanPost ? "Teacher announcement" : "Class discussion"}</Text>
      <ScrollView style={styles.messageList} nestedScrollEnabled>
        {messages.map((message) => <View key={id(message._id)} style={styles.message}>
          <Text style={styles.messageBody}>{message.deleted ? "This message was deleted." : message.body}</Text>
          <Text style={styles.meta}>{message.senderRole === "teacher" ? "Teacher" : message.senderRole === "student" ? "Student" : "School staff"} · {dateTime(message.createdAt)}</Text>
        </View>)}
        {!messages.length ? <Text style={styles.subtitle}>No messages in this group yet.</Text> : null}
      </ScrollView>
      {canReply ? <>
        <TextInput value={reply} onChangeText={setReply} placeholder="Write a reply to your class…" multiline maxLength={5000} editable={!busy} style={styles.input}/>
        <TouchableOpacity onPress={() => void send()} disabled={busy || !reply.trim()} style={[styles.send, (busy || !reply.trim()) && styles.disabled]}>
          <Text style={styles.sendText}>{busy ? "Sending…" : "Send reply"}</Text>
        </TouchableOpacity>
      </> : <Text style={styles.readOnly}>{active.status === "open" ? "This is a teacher-only announcement. You can read the messages but cannot reply." : "This class group is closed."}</Text>}
    </View> : null}
  </View>;
}

const makeStyles = (colors) => StyleSheet.create({
  root: { gap: spacing.md },
  header: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 10 },
  title: { color: colors.ink, fontSize: 19, fontWeight: "900" },
  refresh: { paddingHorizontal: 12, paddingVertical: 8, borderRadius: radius.md, backgroundColor: colors.primarySoft },
  refreshText: { color: colors.primary, fontSize: 11, fontWeight: "800" },
  subtitle: { color: colors.muted, fontSize: 12, lineHeight: 18 },
  panel: { padding: 14, gap: 10, borderWidth: 1, borderColor: colors.border, borderRadius: radius.lg, backgroundColor: colors.surface },
  panelTitle: { color: colors.ink, fontSize: 15, fontWeight: "900" },
  group: { paddingVertical: 10, paddingHorizontal: 9, borderTopWidth: 1, borderTopColor: colors.border, gap: 4 },
  selected: { backgroundColor: colors.primarySoft, borderRadius: radius.md },
  groupTitle: { color: colors.ink, fontSize: 13, fontWeight: "800" },
  preview: { color: colors.ink, fontSize: 12, lineHeight: 17 },
  meta: { color: colors.muted, fontSize: 10, lineHeight: 15 },
  messageList: { maxHeight: 360 },
  message: { alignSelf: "flex-start", maxWidth: "96%", padding: 10, marginVertical: 4, gap: 5, borderRadius: radius.md, backgroundColor: colors.background },
  messageBody: { color: colors.ink, fontSize: 13, lineHeight: 19 },
  input: { minHeight: 72, padding: 10, borderWidth: 1, borderColor: colors.border, borderRadius: radius.md, color: colors.ink, textAlignVertical: "top" },
  send: { alignSelf: "flex-end", paddingHorizontal: 15, paddingVertical: 10, borderRadius: radius.md, backgroundColor: colors.primary },
  sendText: { color: colors.white, fontSize: 12, fontWeight: "900" },
  disabled: { opacity: 0.45 },
  readOnly: { color: colors.muted, fontSize: 11, lineHeight: 17 },
  error: { color: colors.danger, backgroundColor: colors.dangerSoft, padding: 10, borderRadius: radius.md },
  notice: { color: colors.success, backgroundColor: colors.successSoft, padding: 10, borderRadius: radius.md },
});
