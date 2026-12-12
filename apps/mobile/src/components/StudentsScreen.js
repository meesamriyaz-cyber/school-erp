import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ActivityIndicator, Image, RefreshControl, ScrollView, StyleSheet, Text, TextInput, TouchableOpacity, View } from "react-native";
import { getStudentById, getStudents } from "../services/studentService";
import { apiRequest } from "../services/apiClient";
import { GuardianCommunicationPanel } from "./GuardianCommunicationPanel";
import { useTheme } from "../theme/ThemeProvider";
import { radius, spacing } from "../theme/tokens";

const statuses = [
  { key: "all", label: "All" },
  { key: "active", label: "Active" },
  { key: "inactive", label: "Inactive" },
  { key: "withdrawn", label: "Withdrawn" },
];

const enrollmentName = (enrollment) => [enrollment.academicYearId?.name, enrollment.classId?.name, enrollment.sectionId?.name ? `Section ${enrollment.sectionId.name}` : null].filter(Boolean).join(" · ") || "Academic placement";

const displayDate = (value) => {
  if (!value) return "Not provided";
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "Not provided" : date.toLocaleDateString();
};

function StateCard({ title, message, action, onAction, styles }) {
  return <View style={styles.stateCard}><Text style={styles.stateTitle}>{title}</Text><Text style={styles.stateMessage}>{message}</Text>{action ? <TouchableOpacity style={styles.actionButton} onPress={onAction}><Text style={styles.actionText}>{action}</Text></TouchableOpacity> : null}</View>;
}

export function StudentsScreen({ onHome, onAddStudent }) {
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const [students, setStudents] = useState([]);
  const [pagination, setPagination] = useState(null);
  const paginationRef = useRef(null);
  const [searchInput, setSearchInput] = useState("");
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState("all");
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState("");
  const [selectedStudent, setSelectedStudent] = useState(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailError, setDetailError] = useState("");
  const [currentPlacement, setCurrentPlacement] = useState(null);
  const [placementError, setPlacementError] = useState("");
  const [academicHistory, setAcademicHistory] = useState([]);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [historyError, setHistoryError] = useState("");
  const requestVersion = useRef(0);
  const detailRequestVersion = useRef(0);
  const loadingMoreRef = useRef(false);

  const load = useCallback(async ({ refresh = false, nextPage = false } = {}) => {
    if (nextPage && loadingMoreRef.current) return;
    if (nextPage) {
      loadingMoreRef.current = true;
      setLoadingMore(true);
    } else {
      requestVersion.current += 1;
      loadingMoreRef.current = false;
      setLoadingMore(false);
      if (refresh) setRefreshing(true);
      else setLoading(true);
    }

    const requestId = ++requestVersion.current;
    setError("");
    try {
      const page = nextPage ? (paginationRef.current?.page || 1) + 1 : 1;
      const result = await getStudents({ page, limit: 20, search, status });
      if (requestId !== requestVersion.current) return;
      setStudents((current) => nextPage ? [...current, ...result.students] : result.students);
      paginationRef.current = result.pagination;
      setPagination(result.pagination);
    } catch (requestError) {
      if (requestId !== requestVersion.current) return;
      setError(requestError?.message || "Unable to load students.");
      if (!nextPage) {
        setStudents([]);
        paginationRef.current = null;
        setPagination(null);
      }
    } finally {
      if (requestId === requestVersion.current) {
        setLoading(false);
        setRefreshing(false);
        setLoadingMore(false);
        loadingMoreRef.current = false;
      }
    }
  }, [search, status]);

  useEffect(() => {
    void load();
    return () => { requestVersion.current += 1; };
  }, [load]);

  const submitSearch = () => setSearch(searchInput.trim());
  const openStudent = async (student) => {
    const requestId = ++detailRequestVersion.current;
    setSelectedStudent(student);
    setDetailLoading(true);
    setDetailError("");
    setCurrentPlacement(null);
    setPlacementError("");
    setAcademicHistory([]);
    setHistoryError("");
    setHistoryLoading(true);
    try {
      const fullStudent = await getStudentById(student._id);
      if (requestId !== detailRequestVersion.current) return;
      if (fullStudent) setSelectedStudent(fullStudent);
      try {
        const response = await apiRequest(`/enrollments?studentId=${encodeURIComponent(student._id)}`);
        if (requestId !== detailRequestVersion.current) return;
        if (!Array.isArray(response?.data)) throw new Error("Unable to load academic history.");
        setAcademicHistory(response.data);
        setCurrentPlacement(response.data.find((enrollment) => enrollment.status === "active") || null);
      } catch (historyRequestError) {
        if (requestId === detailRequestVersion.current) {
          setHistoryError(historyRequestError?.message || "Unable to load academic history.");
          setPlacementError(historyRequestError?.message || "Unable to load academic placement.");
        }
      }
    } catch (requestError) {
      if (requestId === detailRequestVersion.current) setDetailError(requestError?.message || "Unable to load student details.");
    } finally {
      if (requestId === detailRequestVersion.current) {
        setDetailLoading(false);
        setHistoryLoading(false);
      }
    }
  };

  if (selectedStudent) {
    const address = selectedStudent.address || {};
    const addressText = [address.line1, address.line2, address.city, address.district, address.state, address.postalCode, address.country].filter(Boolean).join(", ");
    const currentGuardianName = selectedStudent.guardianName || "Not provided";
    return <ScrollView contentContainerStyle={styles.content}>
      <TouchableOpacity onPress={() => { detailRequestVersion.current += 1; setSelectedStudent(null); setDetailError(""); setDetailLoading(false); }} style={styles.backLink}><Text style={styles.backLinkText}>‹  Back to students</Text></TouchableOpacity>
      <View style={styles.detailCard}>
        {selectedStudent.photoUrl ? <Image source={{ uri: selectedStudent.photoUrl }} style={styles.avatarLarge} accessibilityLabel="Student profile photo" /> : <View style={styles.avatarLarge}><Text style={styles.avatarLargeText}>{`${(selectedStudent.firstName || "S").slice(0, 1)}${(selectedStudent.lastName || "").slice(0, 1)}`.toUpperCase()}</Text></View>}
        <Text style={styles.detailName}>{[selectedStudent.firstName, selectedStudent.lastName].filter(Boolean).join(" ")}</Text>
        <Text style={styles.detailAdmission}>Admission No. {selectedStudent.admissionNumber || "—"}</Text>
        <View style={[styles.statusPill, selectedStudent.status === "active" ? styles.activePill : styles.inactivePill]}><Text style={styles.statusText}>{selectedStudent.status || "Unknown"}</Text></View>
        {detailLoading ? <ActivityIndicator color={colors.primary} style={{ marginTop: 12 }} /> : null}
        {detailError ? <Text style={styles.errorText}>{detailError}</Text> : null}
      </View>
      <View style={styles.infoCard}>
        <Text style={styles.infoHeading}>Student information</Text>
        <InfoRow styles={styles} label="Date of birth" value={displayDate(selectedStudent.dateOfBirth)} />
        <InfoRow styles={styles} label="Gender" value={selectedStudent.gender?.replaceAll("_", " ") || "Not provided"} />
        <InfoRow styles={styles} label="Admission date" value={displayDate(selectedStudent.admissionDate)} />
      </View>
      <View style={styles.infoCard}>
        <Text style={styles.infoHeading}>Current academic placement</Text>
        {currentPlacement ? <>
          <InfoRow styles={styles} label="Academic year" value={currentPlacement.academicYearId?.name || "Not available"} />
          <InfoRow styles={styles} label="Class" value={currentPlacement.classId?.name || "Not assigned"} />
          <InfoRow styles={styles} label="Section" value={currentPlacement.sectionId?.name || "Not assigned"} />
          <InfoRow styles={styles} label="Enrollment date" value={displayDate(currentPlacement.enrollmentDate)} />
        </> : <Text style={styles.addressText}>{placementError || "No active class placement recorded."}</Text>}
      </View>
      <View style={styles.infoCard}>
        <Text style={styles.infoHeading}>Guardian information</Text>
        <InfoRow styles={styles} label="Guardian" value={currentGuardianName} />
        <InfoRow styles={styles} label="Relationship" value={selectedStudent.guardianRelationship?.replaceAll("_", " ") || "Not provided"} />
        <InfoRow styles={styles} label="Phone" value={selectedStudent.guardianPhone || "Not provided"} />
        <InfoRow styles={styles} label="Email" value={selectedStudent.guardianEmail || "Not provided"} />
      </View>
      <GuardianCommunicationPanel studentId={selectedStudent._id}/>
      <View style={styles.infoCard}>
        <Text style={styles.infoHeading}>Address</Text>
        {[
          ["Address line 1", address.line1], ["Address line 2", address.line2], ["City / Town", address.city],
          ["District", address.district], ["State", address.state], ["Postal code", address.postalCode], ["Country", address.country],
        ].map(([label, value]) => <InfoRow styles={styles} key={label} label={label} value={value || "Not provided"} />)}
        {!addressText ? <Text style={styles.addressText}>No address recorded.</Text> : null}
      </View>
      <View style={styles.infoCard}>
        <View style={styles.historyHeading}>
          <Text style={styles.infoHeading}>Academic history</Text>
          {historyLoading ? <ActivityIndicator size="small" color={colors.primary} /> : <Text style={styles.historyCount}>{academicHistory.length} {academicHistory.length === 1 ? "record" : "records"}</Text>}
        </View>
        {historyError ? <Text style={styles.errorText}>{historyError}</Text> : null}
        {!historyLoading && !historyError && academicHistory.length === 0 ? <Text style={styles.addressText}>No academic history recorded.</Text> : null}
        {academicHistory.map((enrollment) => <View key={enrollment._id} style={styles.historyItem}>
          <View style={styles.historyItemMain}>
            <Text style={styles.historyName}>{enrollmentName(enrollment)}</Text>
            <Text style={styles.historyDate}>Enrolled {displayDate(enrollment.enrollmentDate)}{enrollment.endedAt ? ` · Ended ${displayDate(enrollment.endedAt)}` : ""}</Text>
          </View>
          <View style={[styles.statusPill, enrollment.status === "active" ? styles.activePill : styles.inactivePill]}><Text style={styles.statusText}>{enrollment.status || "Unknown"}</Text></View>
        </View>)}
      </View>
    </ScrollView>;
  }

  return <ScrollView contentContainerStyle={styles.content} refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => load({ refresh: true })} tintColor={colors.primary} />}>
    <View style={styles.headerRow}><View style={{ flex: 1 }}><Text style={styles.kicker}>SCHOOL DIRECTORY</Text><Text style={styles.heading}>Students</Text><Text style={styles.subheading}>{pagination?.total ?? students.length} records</Text></View><View style={styles.headerActions}><TouchableOpacity onPress={onAddStudent} style={styles.addButton}><Text style={styles.addButtonText}>+ Add</Text></TouchableOpacity><TouchableOpacity onPress={onHome} style={styles.homeButton}><Text style={styles.homeButtonText}>Home</Text></TouchableOpacity></View></View>
    <View style={styles.searchRow}><TextInput style={styles.searchInput} value={searchInput} onChangeText={setSearchInput} placeholder="Name or admission number" placeholderTextColor={colors.muted} returnKeyType="search" onSubmitEditing={submitSearch} autoCapitalize="none"/><TouchableOpacity style={styles.searchButton} onPress={submitSearch}><Text style={styles.searchButtonText}>Search</Text></TouchableOpacity></View>
    <View style={styles.statusRow}>{statuses.map((item) => <TouchableOpacity key={item.key} style={[styles.filterChip, status === item.key && styles.filterChipActive]} onPress={() => setStatus(item.key)}><Text style={[styles.filterText, status === item.key && styles.filterTextActive]}>{item.label}</Text></TouchableOpacity>)}</View>
    {loading ? <View style={styles.loading}><ActivityIndicator size="large" color={colors.primary}/><Text style={styles.stateMessage}>Loading students…</Text></View> : null}
    {!loading && error ? <StateCard styles={styles} title="Couldn't load students" message={error} action="Try again" onAction={() => load()}/> : null}
    {!loading && !error && students.length === 0 ? <StateCard title="No students found" message={search ? "Try another name or admission number." : "There are no students matching this filter."} action={search ? "Clear search" : undefined} onAction={() => { setSearchInput(""); setSearch(""); setStatus("all"); }}/> : null}
    {students.map((student) => <TouchableOpacity key={student._id} style={styles.studentCard} onPress={() => openStudent(student)} activeOpacity={0.75}>
      <View style={styles.avatar}><Text style={styles.avatarText}>{(student.firstName || "S").slice(0, 1).toUpperCase()}</Text></View>
      <View style={styles.studentInfo}><Text style={styles.studentName}>{[student.firstName, student.lastName].filter(Boolean).join(" ")}</Text><Text style={styles.studentAdmission}>{student.admissionNumber || "No admission number"}</Text></View>
      <View style={[styles.statusPill, student.status === "active" ? styles.activePill : styles.inactivePill]}><Text style={styles.statusText}>{student.status || "Unknown"}</Text></View>
      <Text style={styles.chevron}>›</Text>
    </TouchableOpacity>)}
    {pagination && pagination.page < pagination.totalPages ? <TouchableOpacity style={styles.loadMore} disabled={loading || refreshing || loadingMore} onPress={() => load({ nextPage: true })}>{loadingMore ? <ActivityIndicator color={colors.primary}/> : <Text style={styles.loadMoreText}>Load more students</Text>}</TouchableOpacity> : null}
  </ScrollView>;
}

function InfoRow({ label, value, styles }) {
  return <View style={styles.infoRow}><Text style={styles.infoLabel}>{label}</Text><Text style={styles.infoValue}>{value}</Text></View>;
}

const createStyles = (colors) => StyleSheet.create({
  content: { padding: spacing.lg, paddingBottom: 34, gap: spacing.md },
  headerRow: { flexDirection: "row", alignItems: "center", gap: 12, marginBottom: 4 },
  kicker: { color: colors.primary, fontSize: 10, fontWeight: "900", letterSpacing: 1.5 },
  heading: { color: colors.ink, fontSize: 29, fontWeight: "900", letterSpacing: -0.7, marginTop: 3 },
  subheading: { color: colors.muted, fontSize: 12, marginTop: 4 },
  headerActions: { flexDirection: "row", gap: 8 },
  addButton: { backgroundColor: colors.primary, borderRadius: radius.md, paddingHorizontal: 15, paddingVertical: 11, shadowColor: colors.primary, shadowOpacity: 0.18, shadowRadius: 8, shadowOffset: { width: 0, height: 4 }, elevation: 2 },
  addButtonText: { color: colors.white, fontWeight: "800" },
  homeButton: { backgroundColor: colors.primarySoft, borderRadius: radius.md, paddingHorizontal: 14, paddingVertical: 10 },
  homeButtonText: { color: colors.primary, fontWeight: "800" },
  searchRow: { flexDirection: "row", gap: 8, padding: 9, borderRadius: radius.lg, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border },
  searchInput: { flex: 1, minWidth: 0, backgroundColor: colors.surfaceMuted, borderWidth: 1, borderColor: colors.border, borderRadius: radius.md, paddingHorizontal: 12, paddingVertical: 11, color: colors.ink, fontSize: 14 },
  searchButton: { backgroundColor: colors.primary, borderRadius: radius.md, paddingHorizontal: 16, justifyContent: "center" },
  searchButtonText: { color: colors.white, fontWeight: "800" },
  statusRow: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  filterChip: { borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface, borderRadius: radius.pill, paddingVertical: 8, paddingHorizontal: 14 },
  filterChipActive: { backgroundColor: colors.primary, borderColor: colors.primary },
  filterText: { color: colors.muted, fontWeight: "700", fontSize: 12 },
  filterTextActive: { color: colors.white },
  studentCard: { flexDirection: "row", alignItems: "center", backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border, borderRadius: radius.lg, padding: 14, gap: 11, shadowColor: colors.ink, shadowOffset: { width: 0, height: 3 }, shadowOpacity: 0.045, shadowRadius: 10, elevation: 1 },
  avatar: { width: 44, height: 44, borderRadius: 15, backgroundColor: colors.primarySoft, alignItems: "center", justifyContent: "center" },
  avatarLarge: { width: 76, height: 76, borderRadius: 26, backgroundColor: colors.primarySoft, alignItems: "center", justifyContent: "center" },
  avatarLargeText: { color: colors.primary, fontWeight: "900", fontSize: 22 },
  avatarText: { color: colors.primary, fontWeight: "900", fontSize: 17 },
  studentInfo: { flex: 1 },
  studentName: { color: colors.ink, fontWeight: "800", fontSize: 14 },
  studentAdmission: { color: colors.muted, fontSize: 11, marginTop: 4 },
  statusPill: { paddingHorizontal: 8, paddingVertical: 4, borderRadius: radius.pill },
  activePill: { backgroundColor: colors.successSoft },
  inactivePill: { backgroundColor: colors.dangerSoft },
  statusText: { color: colors.ink, fontSize: 10, fontWeight: "800", textTransform: "capitalize" },
  chevron: { color: colors.muted, fontSize: 22, marginLeft: 1 },
  stateCard: { backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border, borderRadius: radius.lg, padding: 22, alignItems: "center", gap: 10 },
  stateTitle: { color: colors.ink, fontSize: 17, fontWeight: "800" },
  stateMessage: { color: colors.muted, textAlign: "center", fontSize: 13, lineHeight: 20 },
  actionButton: { backgroundColor: colors.primarySoft, borderRadius: radius.md, paddingHorizontal: 16, paddingVertical: 10 },
  actionText: { color: colors.primary, fontWeight: "800" },
  loading: { alignItems: "center", padding: 24, gap: 10 },
  errorText: { color: colors.danger, fontSize: 12, marginTop: 10 },
  loadMore: { alignItems: "center", backgroundColor: colors.primarySoft, padding: 14, borderRadius: radius.md },
  loadMoreText: { color: colors.primary, fontWeight: "800" },
  backLink: { alignSelf: "flex-start", paddingVertical: 4 },
  backLinkText: { color: colors.primary, fontWeight: "800" },
  detailCard: { backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border, borderRadius: radius.xl, padding: 24, alignItems: "center", gap: 8, shadowColor: colors.ink, shadowOffset: { width: 0, height: 5 }, shadowOpacity: 0.05, shadowRadius: 14, elevation: 2 },
  detailName: { color: colors.ink, fontSize: 22, fontWeight: "900", textAlign: "center" },
  detailAdmission: { color: colors.muted, fontSize: 13 },
  infoCard: { backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border, borderRadius: radius.lg, padding: 18, gap: 13, shadowColor: colors.ink, shadowOffset: { width: 0, height: 3 }, shadowOpacity: 0.035, shadowRadius: 10, elevation: 1 },
  infoHeading: { color: colors.ink, fontSize: 15, fontWeight: "900" },
  infoRow: { flexDirection: "row", gap: 10, justifyContent: "space-between" },
  infoLabel: { color: colors.muted, fontSize: 12, flex: 1 },
  infoValue: { color: colors.ink, fontSize: 12, fontWeight: "700", flex: 1.3, textAlign: "right", textTransform: "capitalize" },
  addressText: { color: colors.ink, fontSize: 13, lineHeight: 20 },
  historyHeading: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  historyCount: { color: colors.muted, fontSize: 11, fontWeight: "700" },
  historyItem: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 10, borderTopWidth: 1, borderTopColor: colors.border, paddingTop: 12 },
  historyItemMain: { flex: 1, gap: 4 },
  historyName: { color: colors.ink, fontSize: 12, fontWeight: "800" },
  historyDate: { color: colors.muted, fontSize: 10, lineHeight: 15 },
});
