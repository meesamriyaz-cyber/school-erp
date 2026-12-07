import { useCallback, useEffect, useMemo, useState } from "react";
import { ActivityIndicator, ScrollView, StyleSheet, Text, TextInput, TouchableOpacity, View } from "react-native";
import { apiRequest } from "../services/apiClient";
import { useAuth } from "../auth/AuthProvider";
import { useTheme } from "../theme/ThemeProvider";
import { radius, spacing } from "../theme/tokens";

const id = (value) => String(value?._id || value || "");
const name = (value) => [value?.firstName, value?.lastName].filter(Boolean).join(" ") || "School user";
const staffRoles = ["school_admin", "principal", "teacher", "accountant", "librarian", "transport_manager"];

function makeAudiences(groups) {
  const audiences = [];
  const wholeClasses = new Map();
  for (const group of groups) {
    if (group.canTargetWholeClass && !wholeClasses.has(id(group.classId))) {
      wholeClasses.set(id(group.classId), {
        key: "class:" + id(group.classId),
        contextType: "class",
        contextId: id(group.classId),
        label: group.className + " · All sections",
        studentIds: [...new Set(groups.filter((item) => id(item.classId) === id(group.classId))
          .flatMap((item) => (item.students || []).map((student) => id(student._id))))],
      });
    }
    if (group.sectionId) {
      audiences.push({
        key: "section:" + id(group.sectionId),
        contextType: "section",
        contextId: id(group.sectionId),
        label: group.className + " · Section " + group.sectionName,
        studentIds: [...new Set((group.students || []).map((student) => id(student._id)))],
      });
    }
  }
  return [...wholeClasses.values(), ...audiences]
    .filter((item) => item.contextId && item.studentIds.length)
    .sort((a, b) => a.label.localeCompare(b.label));
}

export function TeacherGroupMessagingScreen() {
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const { user } = useAuth();
  const [groups, setGroups] = useState([]);
  const [invites, setInvites] = useState([]);
  const [contacts, setContacts] = useState([]);
  const [assignedStudentGroups, setAssignedStudentGroups] = useState([]);
  const [classGroupMessagingEnabled, setClassGroupMessagingEnabled] = useState(false);
  const [type, setType] = useState(user?.role === "teacher" ? "class_group" : "staff_group");
  const [audienceKey, setAudienceKey] = useState("");
  const [deliveryMode, setDeliveryMode] = useState("discussion");
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [chosen, setChosen] = useState([]);
  const [active, setActive] = useState(null);
  const [messages, setMessages] = useState([]);
  const [members, setMembers] = useState([]);
  const [reply, setReply] = useState("");
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const audiences = useMemo(() => makeAudiences(assignedStudentGroups), [assignedStudentGroups]);
  const selectedAudience = audiences.find((item) => item.key === audienceKey) || null;
  const eligible = useMemo(() => {
    if (type === "staff_group") return contacts.filter((contact) => staffRoles.includes(contact.role));
    if (!selectedAudience) return [];
    return contacts.filter((contact) => contact.role === "student"
      && (contact.studentIds || []).some((studentId) => selectedAudience.studentIds.includes(id(studentId))));
  }, [contacts, selectedAudience, type]);

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const [conversationResponse, invitationResponse, contactResponse] = await Promise.all([
        apiRequest("/messaging/unified/conversations"),
        apiRequest("/messaging/unified/invitations"),
        apiRequest("/messaging/unified/contacts"),
      ]);
      if (!conversationResponse?.success || !invitationResponse?.success || !contactResponse?.success) {
        throw new Error("Unable to load group messaging.");
      }
      const nextAudiences = makeAudiences(contactResponse.assignedStudentGroups || []);
      setGroups((conversationResponse.data || []).filter((item) => ["class_group", "staff_group"].includes(item.type)));
      setInvites(invitationResponse.data || []);
      setContacts(contactResponse.data || []);
      setAssignedStudentGroups(contactResponse.assignedStudentGroups || []);
      setClassGroupMessagingEnabled(contactResponse.classGroupMessagingEnabled === true);
      setAudienceKey((current) => nextAudiences.some((item) => item.key === current) ? current : nextAudiences[0]?.key || "");
    } catch (requestError) {
      setError(requestError.message || "Unable to load groups.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { void load(); }, [load]);

  const open = async (conversation) => {
    setActive(conversation);
    setMessages([]);
    setMembers([]);
    setReply("");
    setError("");
    try {
      const [messageResponse, memberResponse] = await Promise.all([
        apiRequest("/messaging/unified/conversations/" + conversation._id + "/messages"),
        apiRequest("/messaging/unified/groups/" + conversation._id + "/members"),
      ]);
      if (!messageResponse?.success || !memberResponse?.success) throw new Error("Unable to open group.");
      setMessages(messageResponse.data || []);
      setMembers(memberResponse.data || []);
      await apiRequest("/messaging/unified/conversations/" + conversation._id + "/read", { method: "PATCH" });
    } catch (requestError) {
      setError(requestError.message || "Unable to open group.");
    }
  };

  const create = async () => {
    if (!title.trim()) { setError("Enter a group name."); return; }
    if (type === "class_group" && (!classGroupMessagingEnabled || !selectedAudience)) {
      setError(classGroupMessagingEnabled ? "Choose an assigned class or section." : "Class messaging is disabled by your school administrator.");
      return;
    }
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const body = type === "class_group"
        ? {
          type, title: title.trim(), description: description.trim(), memberIds: [],
          contextType: selectedAudience.contextType, contextId: selectedAudience.contextId, deliveryMode,
        }
        : { type, title: title.trim(), description: description.trim(), memberIds: chosen };
      const response = await apiRequest("/messaging/unified/groups", { method: "POST", body });
      if (!response?.success || !response.data?.conversation?._id) {
        throw new Error(response?.message || "Unable to create group.");
      }
      setTitle("");
      setDescription("");
      setChosen([]);
      setNotice(type === "class_group"
        ? "Class group created for " + (response.data.audienceCount ?? "the selected") + " active student accounts."
        : "Group created. Members must accept their invitations.");
      await load();
      const created = { ...response.data.conversation, membership: { memberType: "owner", roleAtJoin: user?.role } };
      await open(created);
    } catch (requestError) {
      setError(requestError.message || "Group creation failed. Check participant eligibility.");
    } finally {
      setBusy(false);
    }
  };

  const respond = async (item, accept) => {
    setBusy(true);
    setError("");
    try {
      const response = await apiRequest("/messaging/unified/groups/" + id(item.conversationId) + "/invitation", {
        method: "PATCH", body: { accept },
      });
      if (!response?.success) throw new Error(response?.message || "Unable to update invitation.");
      setNotice(accept ? "You joined the group." : "Invitation declined.");
      await load();
    } catch (requestError) {
      setError(requestError.message || "Invitation update failed.");
    } finally {
      setBusy(false);
    }
  };

  const invite = async (contact) => {
    if (!active) return;
    setBusy(true);
    setError("");
    try {
      const response = await apiRequest("/messaging/unified/groups/" + active._id + "/invitations", {
        method: "POST", body: { targetUserId: id(contact.userId), targetRole: contact.role },
      });
      if (!response?.success) throw new Error(response?.message || "Unable to invite participant.");
      const memberResponse = await apiRequest("/messaging/unified/groups/" + active._id + "/members");
      if (memberResponse?.success) setMembers(memberResponse.data || []);
      setNotice("Invitation sent.");
      await load();
    } catch (requestError) {
      setError(requestError.message || "Participant is not eligible for this group.");
    } finally {
      setBusy(false);
    }
  };

  const send = async () => {
    if (!reply.trim() || !active || active.status !== "open") return;
    if (active.settings?.onlyAdminsCanPost && !["owner", "moderator"].includes(active.membership?.memberType)) {
      setError("Only group owners and moderators can post in this announcement.");
      return;
    }
    setBusy(true);
    setError("");
    try {
      const response = await apiRequest("/messaging/unified/conversations/" + active._id + "/messages", {
        method: "POST", body: { body: reply.trim() },
      });
      if (!response?.success) throw new Error(response?.message || "Unable to send message.");
      setMessages((current) => [...current, response.data]);
      setReply("");
      await load();
    } catch (requestError) {
      setError(requestError.message || "Unable to send message.");
    } finally {
      setBusy(false);
    }
  };

  const leave = async () => {
    if (!active) return;
    setBusy(true);
    setError("");
    try {
      const response = await apiRequest("/messaging/unified/groups/" + active._id + "/members", {
        method: "PATCH", body: { action: "leave" },
      });
      if (!response?.success) throw new Error(response?.message || "Transfer ownership before leaving.");
      setActive(null);
      setMessages([]);
      setMembers([]);
      setNotice("You left the group.");
      await load();
    } catch (requestError) {
      setError(requestError.message || "Unable to leave group.");
    } finally {
      setBusy(false);
    }
  };

  const Button = ({ label, onPress, disabled = false, secondary = false }) => (
    <TouchableOpacity accessibilityRole="button" onPress={onPress} disabled={disabled}
      style={[styles.button, secondary && styles.secondaryButton, disabled && styles.disabled]}>
      <Text style={[styles.buttonText, secondary && styles.secondaryText]}>{label}</Text>
    </TouchableOpacity>
  );
  const toggle = (userId) => setChosen((current) => current.includes(userId)
    ? current.filter((value) => value !== userId)
    : current.length < 49 ? [...current, userId] : current);

  return <View style={styles.root}>
    <Text style={styles.title}>Groups</Text>
    <Text style={styles.muted}>Class groups use your active class and section assignments. The server resolves enrolled student accounts and rechecks eligibility when messages are sent.</Text>
    <Button label="Refresh groups" onPress={() => void load()} disabled={loading} secondary/>
    {error ? <Text accessibilityRole="alert" style={styles.error}>{error}</Text> : null}
    {notice ? <Text accessibilityRole="status" style={styles.notice}>{notice}</Text> : null}
    {loading ? <ActivityIndicator color={colors.primary}/> : <>
      <View style={styles.panel}>
        <Text style={styles.heading}>Pending invitations ({invites.length})</Text>
        {invites.length ? invites.map((item) => <View key={id(item._id)} style={styles.row}>
          <View style={{ flex: 1 }}><Text style={styles.name}>{item.conversationId?.title || "Group invitation"}</Text>
            <Text style={styles.muted}>{item.conversationId?.type === "class_group" ? "Class group" : "Staff group"}</Text></View>
          <Button label="Accept" onPress={() => void respond(item, true)} disabled={busy}/>
          <Button label="Decline" onPress={() => void respond(item, false)} disabled={busy} secondary/>
        </View>) : <Text style={styles.muted}>No pending invitations.</Text>}
      </View>
      <View style={styles.panel}>
        <Text style={styles.heading}>Create a staff or class group</Text>
        {user?.role === "teacher" ? <View style={styles.row}>
          <Button label="Class / section" onPress={() => { setType("class_group"); setChosen([]); }} disabled={type === "class_group"} secondary/>
          <Button label="Staff group" onPress={() => { setType("staff_group"); setChosen([]); }} disabled={type === "staff_group"} secondary/>
        </View> : null}
        {type === "class_group" ? <>
          {!classGroupMessagingEnabled ? <Text style={styles.error}>Class and section messaging is disabled by your school administrator.</Text> : <>
            <Text style={styles.muted}>Assigned audience</Text>
            <View style={styles.roster}>{audiences.map((audience) => <TouchableOpacity key={audience.key}
              onPress={() => setAudienceKey(audience.key)} style={[styles.contact, audienceKey === audience.key && styles.selected]}>
              <Text style={styles.name}>{audience.label}</Text>
              <Text style={styles.muted}>{audience.studentIds.length} active student records · {audienceKey === audience.key ? "Selected" : "Tap to select"}</Text>
            </TouchableOpacity>)}
              {!audiences.length ? <Text style={styles.muted}>No class or section audience is available from your current assignments.</Text> : null}
            </View>
            <Text style={styles.muted}>Message permissions</Text>
            <View style={styles.row}>
              <Button label="Discussion · students can reply" onPress={() => setDeliveryMode("discussion")} disabled={deliveryMode === "discussion"} secondary/>
              <Button label="Announcement · teacher posts only" onPress={() => setDeliveryMode("announcement")} disabled={deliveryMode === "announcement"} secondary/>
            </View>
          </>}
        </> : null}
        <TextInput value={title} onChangeText={setTitle} placeholder="Group name" maxLength={160} style={styles.input}/>
        <TextInput value={description} onChangeText={setDescription} placeholder="Description (optional)" maxLength={1000} style={styles.input}/>
        {type === "staff_group" ? <>
          <Text style={styles.muted}>Initial invitees ({chosen.length}/49)</Text>
          <View style={styles.roster}>{eligible.map((contact) => <TouchableOpacity key={id(contact.userId)} onPress={() => toggle(id(contact.userId))}
            style={[styles.contact, chosen.includes(id(contact.userId)) && styles.selected]}>
            <Text style={styles.name}>{name(contact)}</Text>
            <Text style={styles.muted}>{contact.role} · {chosen.includes(id(contact.userId)) ? "Selected" : "Tap to select"}</Text>
          </TouchableOpacity>)}
            {!eligible.length ? <Text style={styles.muted}>No eligible colleagues available.</Text> : null}
          </View>
        </> : <Text style={styles.muted}>Recipients are resolved automatically from active enrollments and active student accounts. You do not need to select students individually.</Text>}
        <Button label={busy ? "Creating…" : type === "class_group" ? "Create class group" : "Create group and invite"}
          onPress={() => void create()} disabled={busy || !title.trim() || (type === "class_group" && (!classGroupMessagingEnabled || !selectedAudience))}/>
      </View>
      <View style={styles.panel}>
        <Text style={styles.heading}>Your groups ({groups.length})</Text>
        {groups.map((group) => <TouchableOpacity key={id(group._id)} onPress={() => void open(group)} style={styles.group}>
          <Text style={styles.name}>{group.title || "Group conversation"}</Text>
          <Text style={styles.muted}>{group.type === "class_group" ? "Class group" : "Staff group"} · {group.memberCount || 0} members · {group.status}</Text>
          <Text style={styles.muted}>{group.lastMessagePreview || group.description || "No messages yet"}</Text>
        </TouchableOpacity>)}
        {!groups.length ? <Text style={styles.muted}>No groups yet.</Text> : null}
      </View>
    </>}
    {active ? <View style={styles.panel}>
      <Text style={styles.heading}>{active.title || "Group conversation"}</Text>
      {active.type === "class_group" ? <Text style={styles.muted}>{active.contextType === "section" ? "Section audience" : "Whole-class audience"} · {active.settings?.onlyAdminsCanPost ? "Teacher announcements" : "Discussion"}</Text> : null}
      <Text style={styles.muted}>Members</Text>
      {members.map((member) => <View key={id(member._id)} style={styles.member}>
        <Text style={styles.name}>{name(member.userId)}</Text>
        <Text style={styles.muted}>{member.roleAtJoin} · {member.memberType} · {member.status}</Text>
      </View>)}
      {active.type === "staff_group" ? <>
        <Text style={styles.muted}>Invite eligible colleagues</Text>
        {contacts.filter((contact) => staffRoles.includes(contact.role)
          && !members.some((member) => id(member.userId) === id(contact.userId))).slice(0, 30).map((contact) => <View key={id(contact.userId)} style={styles.row}>
          <Text style={[styles.name, { flex: 1 }]}>{name(contact)} · {contact.role}</Text>
          <Button label="Invite" onPress={() => void invite(contact)} disabled={busy} secondary/>
        </View>)}
      </> : null}
      <Text style={styles.muted}>Messages</Text>
      {messages.map((message) => <View key={id(message._id)} style={styles.message}>
        <Text style={styles.messageText}>{message.body}</Text>
        <Text style={styles.muted}>{message.senderRole || "Member"}</Text>
      </View>)}
      {!messages.length ? <Text style={styles.muted}>No messages yet.</Text> : null}
      {active.status === "open" && (!active.settings?.onlyAdminsCanPost || ["owner", "moderator"].includes(active.membership?.memberType))
        ? <><TextInput value={reply} onChangeText={setReply} placeholder="Write a group message…" multiline maxLength={5000} style={styles.input}/>
          <Button label={busy ? "Sending…" : "Send message"} onPress={() => void send()} disabled={busy || !reply.trim()}/>
        </> : active.status === "open"
          ? <Text style={styles.muted}>This is a teacher-only announcement. Students can read messages but cannot post.</Text>
          : <Text style={styles.muted}>This group is closed.</Text>}
      {active.status === "open" && active.membership?.memberType !== "owner"
        ? <Button label="Leave group" onPress={() => void leave()} disabled={busy} secondary/> : null}
    </View> : null}
  </View>;
}

const createStyles = (colors) => StyleSheet.create({
  root: { gap: spacing.md },
  title: { color: colors.ink, fontSize: 19, fontWeight: "900" },
  heading: { color: colors.ink, fontSize: 15, fontWeight: "900" },
  muted: { color: colors.muted, fontSize: 11, lineHeight: 16 },
  name: { color: colors.ink, fontSize: 12, fontWeight: "800" },
  panel: { backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border, borderRadius: radius.lg, padding: 14, gap: 10 },
  row: { flexDirection: "row", alignItems: "center", flexWrap: "wrap", gap: 7, borderTopWidth: 1, borderTopColor: colors.border, paddingTop: 8 },
  button: { backgroundColor: colors.primary, borderRadius: radius.md, paddingHorizontal: 11, paddingVertical: 9 },
  buttonText: { color: colors.white, fontSize: 11, fontWeight: "900" },
  secondaryButton: { backgroundColor: colors.background, borderWidth: 1, borderColor: colors.border },
  secondaryText: { color: colors.ink },
  disabled: { opacity: 0.45 },
  input: { borderWidth: 1, borderColor: colors.border, borderRadius: radius.md, padding: 10, color: colors.ink, minHeight: 42 },
  roster: { gap: 5, maxHeight: 220 },
  contact: { borderWidth: 1, borderColor: colors.border, borderRadius: radius.md, padding: 9 },
  selected: { backgroundColor: colors.primarySoft, borderColor: colors.primary },
  group: { borderTopWidth: 1, borderTopColor: colors.border, paddingTop: 9, gap: 3 },
  member: { borderTopWidth: 1, borderTopColor: colors.border, paddingTop: 6 },
  message: { alignSelf: "flex-start", backgroundColor: colors.background, borderRadius: radius.md, padding: 10, maxWidth: "95%" },
  messageText: { color: colors.ink, fontSize: 13 },
  error: { color: colors.danger, backgroundColor: colors.dangerSoft, padding: 10, borderRadius: radius.md },
  notice: { color: colors.success, backgroundColor: colors.successSoft, padding: 10, borderRadius: radius.md },
});
