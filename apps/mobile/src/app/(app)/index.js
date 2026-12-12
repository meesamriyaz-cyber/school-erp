import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AccessibilityInfo, ActivityIndicator, Image, RefreshControl, ScrollView, StyleSheet, Text, TouchableOpacity, View } from "react-native";
import Animated, { FadeIn } from "react-native-reanimated";
import { useAuth } from "../../auth/AuthProvider";
import { AppScreen } from "../../components/AppScreen";
import { getDashboardOverview } from "../../services/dashboardService";
import { apiRequest } from "../../services/apiClient";
import { getTimetable } from "../../services/timetableService";
import { StudentsScreen } from "../../components/StudentsScreen";
import { StudentAdmissionScreen } from "../../components/StudentAdmissionScreen";
import { EnrollmentsScreen } from "../../components/EnrollmentsScreen";
import { FeesScreen } from "../../components/FeesScreen";
import { ExaminationsScreen } from "../../components/ExaminationsScreen";
import { ReportsScreen } from "../../components/ReportsScreen";
import { CertificatesScreen } from "../../components/CertificatesScreen";
import { StudentDocumentsScreen } from "../../components/StudentDocumentsScreen";
import { AttendanceScreen } from "../../components/AttendanceScreen";
import { StaffScreen } from "../../components/StaffScreen";
import { TimetableScreen } from "../../components/TimetableScreen";
import { TeacherWorkspaceScreen } from "../../components/TeacherWorkspaceScreen";
import { StudentWorkspaceScreen } from "../../components/StudentWorkspaceScreen";
import { PlatformAdminScreen } from "../../components/PlatformAdminScreen";
import { ParentMessagingScreen } from "../../components/ParentMessagingScreen";
import { StaffCommunicationsScreen } from "../../components/StaffCommunicationsScreen";
import { colors, motion, radius, spacing } from "../../theme/tokens";
import { MobileIcon } from "../../components/MobileIcon";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useTheme } from "../../theme/ThemeProvider";

const tabs = [
  { key: "home", label: "Home", icon: "home" },
  { key: "students", label: "Students", icon: "users" },
  { key: "attendance", label: "Attendance", icon: "check" },
  { key: "timetable", label: "Timetable", icon: "calendar" },
  { key: "staff", label: "Staff", icon: "graduation" },
  { key: "communications", label: "Communications", icon: "message-circle" },
  { key: "more", label: "More", icon: "more" },
];
const formatNumber = (value) => Number(value || 0).toLocaleString("en-IN");
const formatMoney = (value) => "₹" + Number(value || 0).toLocaleString("en-IN", { maximumFractionDigits: 0 });

function MetricCard({ styles, icon, label, value, note, tint, admin = false, iconColor }) {
  return <View style={[styles.metricCard, admin && styles.adminMetricCard]}>
    <View style={[styles.metricIcon, admin && styles.adminMetricIcon, { backgroundColor: tint }]}><MobileIcon name={icon} size={17} color={iconColor || colors.primary} /></View>
    <Text style={styles.metricLabel}>{label}</Text>
    <Text style={styles.metricValue}>{value}</Text>
    <Text style={styles.metricNote}>{note}</Text>
  </View>;
}

function SectionHeader({ styles, title, subtitle, action, onAction }) {
  return <View style={styles.sectionHeader}>
    <View style={{ flex: 1 }}><Text style={styles.sectionTitle}>{title}</Text>{subtitle ? <Text style={styles.sectionSubtitle}>{subtitle}</Text> : null}</View>
    {action ? <TouchableOpacity onPress={onAction}><Text style={styles.sectionAction}>{action}</Text></TouchableOpacity> : null}
  </View>;
}

function ComingSoon({ styles, title, description, onHome }) {
  return <View style={styles.comingSoon}>
    <View style={styles.comingIcon}><Text style={styles.comingIconText}>SE</Text></View>
    <Text style={styles.comingTitle}>{title}</Text>
    <Text style={styles.comingDescription}>{description}</Text>
    <TouchableOpacity style={styles.secondaryButton} onPress={onHome}><Text style={styles.secondaryButtonText}>Back to dashboard</Text></TouchableOpacity>
  </View>;
}

function ParentCommunicationScreen({ styles, announcements, notifications, onRefresh }) {
  const [busyId, setBusyId] = useState("");
  const [section, setSection] = useState("notices");
  return <View style={styles.scrollContent}>
    <View style={styles.welcomeBlock}>
      <Text style={styles.kicker}>SCHOOL COMMUNICATION</Text>
      <Text style={styles.welcomeTitle}>Family workspace</Text>
      <Text style={styles.welcomeText}>School notices, notifications and direct communication with your ward's teachers.</Text>
    </View>
    <View style={styles.parentTabs}>
      {[["notices","Notices"],["notifications","Notifications"],["messages","Messages"]].map(([key,label]) => <TouchableOpacity key={key} accessibilityRole="tab" accessibilityState={{selected:section===key}} onPress={() => setSection(key)} style={[styles.parentTab,section===key&&styles.parentTabActive]}><Text style={[styles.parentTabText,section===key&&styles.parentTabTextActive]}>{label}{key==="notifications"&&notifications.some(item=>!item.readAt)? " · "+notifications.filter(item=>!item.readAt).length:""}</Text></TouchableOpacity>)}
    </View>
    {section === "notices" ? <View style={styles.panel}>
      <SectionHeader styles={styles} title="School notices" subtitle={`${announcements.length} updates`} action="Refresh" onAction={onRefresh}/>
      {announcements.length ? announcements.map((item) => <View key={String(item._id)} style={styles.teacherPeriod}><View style={{flex:1,gap:4}}><Text style={styles.examName}>{item.title || "School notice"}</Text><Text style={styles.detailText}>{item.body || ""}</Text><Text style={styles.metricNote}>{item.publishedAt ? new Date(item.publishedAt).toLocaleDateString("en-IN") : ""}</Text></View></View>) : <Text style={styles.emptyText}>No current school notices.</Text>}
    </View> : null}
    {section === "notifications" ? <View style={styles.panel}>
      <SectionHeader styles={styles} title="Notifications" subtitle={`${notifications.filter((item) => !item.readAt).length} unread`} action="Refresh" onAction={onRefresh}/>
      {notifications.length ? notifications.map((item) => <TouchableOpacity key={String(item._id)} disabled={Boolean(item.readAt) || Boolean(busyId)} onPress={async () => {
        setBusyId(String(item._id));
        try { await apiRequest(`/portal/notifications/${item._id}/read`, { method: "PATCH" }); await onRefresh(); }
        catch { /* The next refresh will keep the notification unread. */ }
        finally { setBusyId(""); }
      }} style={styles.teacherPeriod}><View style={{flex:1,gap:4}}><Text style={styles.examName}>{item.title || "School update"}</Text><Text style={styles.detailText}>{item.body || ""}</Text><Text style={styles.metricNote}>{item.readAt ? "Read" : "Tap to mark as read"} · {item.createdAt ? new Date(item.createdAt).toLocaleDateString("en-IN") : ""}</Text></View></TouchableOpacity>) : <Text style={styles.emptyText}>No notifications yet.</Text>}
    </View> : null}
    {section === "messages" ? <ParentMessagingScreen/> : null}
  </View>;
}

export default function AppHomeScreen() {
  const { user, signOut, schoolContext } = useAuth();
  const { colors: themeColors } = useTheme();
  const insets = useSafeAreaInsets();
  const styles = useMemo(() => createStyles(themeColors), [themeColors]);
  const [report, setReport] = useState(null);
  const [teacherEntries, setTeacherEntries] = useState([]);
  const [portalAnnouncements, setPortalAnnouncements] = useState([]);
  const [portalNotifications, setPortalNotifications] = useState([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState("");
  const [activeTab, setActiveTab] = useState("home");
  const [reduceMotion, setReduceMotion] = useState(true);
  const mountedRef = useRef(false);
  const requestIdRef = useRef(0);

  useEffect(() => {
    mountedRef.current = true;
    const updateReduceMotion = (enabled) => {
      if (mountedRef.current) setReduceMotion(Boolean(enabled));
    };
    AccessibilityInfo.isReduceMotionEnabled()
      .then(updateReduceMotion)
      .catch(() => updateReduceMotion(true));
    const subscription = AccessibilityInfo.addEventListener("reduceMotionChanged", updateReduceMotion);
    return () => {
      mountedRef.current = false;
      requestIdRef.current += 1;
      subscription?.remove?.();
    };
  }, []);

  const isTeacher = user?.role === "teacher";
  const isLearnerAccount = user?.role === "student" || user?.role === "parent";
  const isStudentAccount = user?.role === "student";
  const isSchoolAdministrator = ["school_admin", "principal"].includes(user?.role);
  const isPrincipal = user?.role === "principal";
  const isPlatformAdministrator = user?.role === "platform_admin";
  const hasMobileWorkspace = isTeacher || isLearnerAccount || isSchoolAdministrator;
  const visibleTabs = isPrincipal ? [
    { key: "home", label: "Home", icon: "home" },
    { key: "students", label: "Students", icon: "users" },
    { key: "attendance", label: "Attendance", icon: "check" },
    { key: "examinations", label: "Exams", icon: "file" },
    { key: "more", label: "More", icon: "more" },
  ] : user?.role === "school_admin" ? [
    { key: "home", label: "Home", icon: "home" },
    { key: "students", label: "People", icon: "users" },
    { key: "attendance", label: "Operations", icon: "clipboard-list" },
    { key: "fees", label: "Finance", icon: "wallet" },
    { key: "more", label: "Modules", icon: "grid" },
  ] : isLearnerAccount ? tabs.filter(tab => ["home", "more"].includes(tab.key)) : isTeacher ? [
    ...tabs.filter(tab => ["home", "timetable"].includes(tab.key)),
    { key: "teacher", label: "Teaching", icon: "book" },
    ...tabs.filter(tab => tab.key === "more"),
  ] : isSchoolAdministrator ? tabs : tabs.filter(tab => tab.key === "more");

  const loadTeacherHome = useCallback(async (isRefresh = false) => {
    const requestId = ++requestIdRef.current;
    if (isRefresh) setRefreshing(true); else setLoading(true);
    setError("");
    try {
      const response = await getTimetable();
      if (!response?.success || !Array.isArray(response.data)) throw new Error(response?.message || "Unable to load your teaching schedule.");
      if (mountedRef.current && requestId === requestIdRef.current) setTeacherEntries(response.data);
    } catch (requestError) {
      if (mountedRef.current && requestId === requestIdRef.current) setError(requestError?.message || "Unable to load your teaching schedule.");
    } finally {
      if (mountedRef.current && requestId === requestIdRef.current) {
        setLoading(false);
        setRefreshing(false);
      }
    }
  }, []);

  const loadPortalHome = useCallback(async (isRefresh = false) => {
    const requestId = ++requestIdRef.current;
    if (isRefresh) setRefreshing(true); else setLoading(true);
    setError("");
    try {
      const [announcementsResponse, notificationsResponse] = await Promise.all([
        apiRequest("/portal/announcements"), apiRequest("/portal/notifications"),
      ]);
      if (mountedRef.current && requestId === requestIdRef.current) {
        setPortalAnnouncements(Array.isArray(announcementsResponse?.data) ? announcementsResponse.data : []);
        setPortalNotifications(Array.isArray(notificationsResponse?.data) ? notificationsResponse.data : []);
      }
    } catch (requestError) {
      if (mountedRef.current && requestId === requestIdRef.current) setError(requestError?.message || "Unable to load your student portal.");
    } finally {
      if (mountedRef.current && requestId === requestIdRef.current) { setLoading(false); setRefreshing(false); }
    }
  }, []);

  const loadDashboard = useCallback(async (isRefresh = false) => {
    const requestId = ++requestIdRef.current;
    if (isRefresh) setRefreshing(true); else setLoading(true);
    setError("");
    try {
      const data = await getDashboardOverview();
      if (mountedRef.current && requestId === requestIdRef.current) setReport(data);
    } catch (requestError) {
      if (mountedRef.current && requestId === requestIdRef.current) setError(requestError?.message || "Unable to load dashboard information.");
    } finally {
      if (mountedRef.current && requestId === requestIdRef.current) {
        setLoading(false);
        setRefreshing(false);
      }
    }
  }, []);

  useEffect(() => {
    if (activeTab !== "home") return;
    if (isTeacher) loadTeacherHome(true);
    else if (isLearnerAccount) loadPortalHome(true);
    else if (isSchoolAdministrator) loadDashboard(true);
  }, [activeTab, isTeacher, isLearnerAccount, isSchoolAdministrator, loadDashboard, loadTeacherHome, loadPortalHome]);

  const fullName = [user?.firstName, user?.lastName].filter(Boolean).join(" ") || (isLearnerAccount ? "Student" : "Administrator");
  const role = (user?.role || "school user").replaceAll("_", " ");
  const teacherYearNames = [...new Set(teacherEntries.map((entry) => entry.academicYearId?.name).filter(Boolean))];
  const yearName = isTeacher
    ? (teacherYearNames.length === 1 ? teacherYearNames[0] : teacherYearNames.length > 1 ? "Multiple academic years" : "Academic year not available")
    : report?.academicYear?.name || "Academic year not set";
  const onHome = () => setActiveTab("home");

  if (isPlatformAdministrator) return <PlatformAdminScreen user={user} onSignOut={signOut}/>;

  if (!hasMobileWorkspace) {
    const unavailableTitle = isPlatformAdministrator
      ? "Platform admin workspace"
      : user?.role === "accountant"
        ? "Accounts module not enabled"
        : user?.role === "transport_manager"
          ? "Transport module not enabled"
          : "Workspace not available";
    const unavailableDescription = isPlatformAdministrator
      ? "Platform administration is kept separate from school administration and is currently available on the web workspace."
      : user?.role === "accountant"
        ? "Advanced Accounts is an optional module. This mobile account does not currently have an enabled Accounts workspace. Core school fee collection remains available to school administrators."
        : user?.role === "transport_manager"
          ? "Transport is an optional module and no Transport workspace is currently enabled for this school account."
          : "A dedicated workspace for this role is not currently available in the mobile app. Your account has not been given the school administrator workspace.";
    return <AppScreen style={styles.screen} edges={["top", "bottom"]}>
      <View style={styles.topHeader}>
        <View style={styles.brand}>
          <View style={styles.brandMark}><Text style={styles.brandMarkText}>SE</Text></View>
          <View><Text style={styles.brandName}>SCHOOL ERP</Text><Text style={styles.brandCaption}>ACCOUNT WORKSPACE</Text></View>
        </View>
      </View>
      <View style={styles.scrollContent}>
        <View style={styles.comingSoon}>
          <View style={styles.comingIcon}><Text style={styles.comingIconText}>SE</Text></View>
          <Text style={styles.comingTitle}>{unavailableTitle}</Text>
          <Text style={styles.comingDescription}>{unavailableDescription}</Text>
        </View>
        <TouchableOpacity style={styles.signOutButton} onPress={signOut}>
          <Text style={styles.signOutText}>Sign out</Text><Text style={styles.signOutArrow}>→</Text>
        </TouchableOpacity>
      </View>
    </AppScreen>;
  }

  return <AppScreen style={styles.screen} edges={["top"]}>
    <View style={styles.topHeader}>
      <View style={styles.brand}>
        {schoolContext?.school?.branding?.logoUrl ? <Image source={{ uri: schoolContext.school.branding.logoUrl }} style={styles.brandLogo} resizeMode="contain"/> : <View style={styles.brandMark}><Text style={styles.brandMarkText}>{(schoolContext?.school?.name || "SE").split(" ").map(part => part[0]).join("").slice(0,2).toUpperCase()}</Text></View>}
        <View><Text style={styles.brandName}>{schoolContext?.school?.name || "SCHOOL ERP"}</Text><Text style={styles.brandCaption}>{user?.role === "school_admin" ? "ADMINISTRATION WORKSPACE" : user?.role === "principal" ? "LEADERSHIP WORKSPACE" : "SCHOOL WORKSPACE"}</Text></View>
      </View>
      {!isStudentAccount ? <TouchableOpacity style={styles.profileButton} onPress={() => setActiveTab("more")} accessibilityLabel="Open profile and settings">
        <Text style={styles.profileInitials}>{fullName.split(/\s+/).map((part) => part[0]).join("").slice(0, 2).toUpperCase()}</Text>
      </TouchableOpacity> : null}
    </View>

    <Animated.View key={activeTab} entering={reduceMotion ? undefined : FadeIn.duration(motion.fast)} style={{ flex: 1 }}>
    {activeTab === "home" ? (isStudentAccount ? <StudentWorkspaceScreen user={user} onSignOut={signOut}/> : <ScrollView contentContainerStyle={styles.scrollContent} refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => isTeacher ? loadTeacherHome(true) : isLearnerAccount ? loadPortalHome(true) : loadDashboard(true)} tintColor={themeColors.primary} />}>
      {!isTeacher && !isLearnerAccount ? <View style={[styles.welcomeBlock, styles.adminWelcomeBlock]}>
        <Text style={[styles.kicker, styles.adminKicker]}>{isPrincipal ? "LEADERSHIP BRIEFING" : "SCHOOL OVERVIEW"}</Text>
        <Text style={[styles.welcomeTitle, styles.adminWelcomeTitle]}>Good day, {user?.firstName || (isPrincipal ? "Principal" : "Administrator")}.</Text>
        <Text style={[styles.welcomeText, styles.adminWelcomeText]}>{isPrincipal ? "Review the signals that need leadership attention across your school." : "Here’s what’s happening at your school today."}</Text>
        <View style={[styles.yearPill, styles.adminYearPill]}><View style={styles.yearDot}/><Text style={[styles.yearText, styles.adminYearText]}>{yearName}</Text></View>
      </View> : null}

      {user?.role === "parent" ? <ParentCommunicationScreen styles={styles} announcements={portalAnnouncements} notifications={portalNotifications} onRefresh={() => loadPortalHome(true)} /> : null}
      {isTeacher ? <>
        {loading && teacherEntries.length === 0 ? <View style={styles.stateCard}><ActivityIndicator color={colors.primary}/><Text style={styles.stateText}>Loading your teaching schedule…</Text></View> : null}
        {error ? <View style={styles.errorCard}><Text style={styles.errorText}>{error}</Text><TouchableOpacity style={styles.retryButton} onPress={() => loadTeacherHome()}><Text style={styles.retryText}>Try again</Text></TouchableOpacity></View> : null}
        {!loading && !error ? <>
          <View style={styles.welcomeBlock}>
            <Text style={styles.kicker}>TEACHER WORKSPACE</Text>
            <Text style={styles.welcomeTitle}>Good day, {user?.firstName || "Teacher"}.</Text>
            <Text style={styles.welcomeText}>Here’s your teaching overview for today.</Text>
            <View style={styles.yearPill}><View style={styles.yearDot}/><Text style={styles.yearText}>{yearName}</Text></View>
          </View>
          <View style={styles.metricsGrid}>
            <MetricCard styles={styles} iconColor={themeColors.primary} icon="activity" label="Weekly periods" value={formatNumber(teacherEntries.length)} note="Active timetable entries" tint="#E8F1FC"/>
            <MetricCard styles={styles} iconColor={themeColors.primary} icon="book" label="Subjects" value={formatNumber(new Set(teacherEntries.map(e => String(e.assignmentId?.subjectId?._id || e.assignmentId?.subjectId?.id || e.assignmentId?.subjectId || ""))).size)} note="Assigned subjects" tint="#E6F5ED"/>
            <MetricCard styles={styles} iconColor={themeColors.primary} icon="user" label="Classes" value={formatNumber(new Set(teacherEntries.map(e => String(e.classId?._id || e.classId?.id || e.classId || ""))).size)} note="Assigned classes" tint="#F0EAFE"/>
          </View>
          <View style={styles.panel}>
            <SectionHeader styles={styles} title="Today's timetable" subtitle={new Date().toLocaleDateString("en-IN", { weekday: "long", day: "numeric", month: "long" })}/>
            {teacherEntries.filter(e => e.dayOfWeek === (new Date().getDay() === 0 ? 7 : new Date().getDay())).sort((a,b) => a.startTime.localeCompare(b.startTime)).map(entry => <View key={entry._id} style={styles.teacherPeriod}>
              <View style={styles.teacherTime}><Text style={styles.teacherPeriodTime}>{entry.startTime}–{entry.endTime}</Text><Text style={styles.metricNote}>Period {entry.periodNumber}</Text></View>
              <View style={{flex:1,gap:3}}><Text style={styles.examName}>{entry.assignmentId?.subjectId?.name || "Subject"}</Text><Text style={styles.detailText}>{entry.classId?.name || "Class"}{entry.sectionId?.name ? " · " + entry.sectionId.name : ""}</Text><Text style={styles.metricNote}>{entry.room ? "Room " + entry.room : "Room not assigned"}</Text></View>
            </View>)}
            {teacherEntries.filter(e => e.dayOfWeek === (new Date().getDay() === 0 ? 7 : new Date().getDay())).length === 0 ? <Text style={styles.emptyText}>No periods are scheduled for you today.</Text> : null}
          </View>
          <TouchableOpacity style={styles.teacherTimetableButton} onPress={() => setActiveTab("timetable")}><Text style={styles.teacherTimetableText}>View full weekly timetable  →</Text></TouchableOpacity>
        </> : null}
      </> : <>
      {loading && !report ? <View style={styles.stateCard}><ActivityIndicator color={colors.primary}/><Text style={styles.stateText}>Loading your school dashboard…</Text></View> : null}
      {error && !report ? <View style={styles.errorCard}><Text style={styles.errorText}>{error}</Text><TouchableOpacity style={styles.retryButton} onPress={() => loadDashboard()}><Text style={styles.retryText}>Try again</Text></TouchableOpacity></View> : null}

      {report ? <>
        <SectionHeader styles={styles} title={isPrincipal ? "Institutional overview" : "School snapshot"} subtitle={isPrincipal ? "Leadership indicators and decision support" : "Live operational indicators"} />
        <View style={styles.adminPulse}>
          <View style={styles.adminPulseMain}>
            <Text style={styles.adminPulseKicker}>TODAY'S ATTENDANCE</Text>
            <Text style={styles.adminPulseRate}>{report.attendance?.today?.percentage == null ? "—" : String(report.attendance.today.percentage) + "%"}</Text>
            <Text style={styles.adminPulseCaption}>{report.attendance?.today?.percentage == null ? "Attendance not recorded yet" : "Attendance rate"}</Text>
            <View style={styles.adminPulseBreakdown}>
              <View><Text style={styles.adminPulseValue}>{report.attendance?.today?.percentage == null ? "—" : formatNumber(report.attendance?.today?.present)}</Text><Text style={styles.adminPulseLabel}>Present</Text></View>
              <View><Text style={styles.adminPulseValue}>{report.attendance?.today?.percentage == null ? "—" : formatNumber(report.attendance?.today?.late)}</Text><Text style={styles.adminPulseLabel}>Late</Text></View>
              <View><Text style={styles.adminPulseValue}>{report.attendance?.today?.percentage == null ? "—" : formatNumber(report.attendance?.today?.absent)}</Text><Text style={styles.adminPulseLabel}>Absent</Text></View>
            </View>
          </View>
          <View style={styles.adminPulseFinance}>
            <Text style={styles.adminPulseKicker}>NET FEE COLLECTION</Text>
            <Text style={styles.adminPulseMoney}>{formatMoney(report.fees?.net)}</Text>
            <Text style={styles.adminPulseOutstanding}>{formatMoney(report.fees?.outstanding)} outstanding</Text>
          </View>
        </View>
        <View style={[styles.metricsGrid, styles.adminMetricsGrid]}>
          <MetricCard styles={styles} iconColor={themeColors.primary} admin icon="user" label="Active students" value={formatNumber(report.students?.active)} note={formatNumber(report.students?.total) + " records"} tint="#E8F1FC"/>
          <MetricCard styles={styles} iconColor={themeColors.primary} admin icon="users" label="Teaching staff" value={formatNumber(report.staff?.teaching)} note={formatNumber(report.staff?.totalActive) + " active staff"} tint="#F0EAFE"/>
          <MetricCard styles={styles} iconColor={themeColors.primary} admin icon="graduation" label="Active enrollments" value={formatNumber(report.enrollments?.active)} note={formatNumber(report.enrollments?.completed) + " completed"} tint="#E6F5ED"/>
        </View>

        <View style={[styles.panel, styles.adminPanel]}>
          <SectionHeader styles={styles} title="Attendance trend" subtitle="Recent monthly records" />
          {report.attendance?.trend?.length ? <View style={styles.chart}>
            {report.attendance.trend.map((item) => {
              const max = Math.max(1, ...report.attendance.trend.map((entry) => entry.marked || 0));
              const height = Math.max(6, (item.marked / max) * 100);
              const month = new Date(`${item.month}-01T00:00:00Z`).toLocaleDateString("en", { month: "short", timeZone: "UTC" });
              return <View style={styles.chartColumn} key={item.month}><Text style={styles.chartValue}>{formatNumber(item.marked)}</Text><View style={styles.chartTrack}><View style={[styles.chartBar, { height: `${height}%` }]} /></View><Text style={styles.chartMonth}>{month}</Text></View>;
            })}
          </View> : <Text style={styles.emptyText}>No recent attendance records to display.</Text>}
        </View>

        <View style={[styles.panel, styles.adminPanel]}>
          <SectionHeader styles={styles} title="Academic performance" subtitle="Latest published examination" />
          {report.examinations?.latestResult ? <><Text style={styles.examName}>{report.examinations.latestResult.name}</Text><View style={styles.performanceRow}>
            <PerformanceMetric styles={styles} value={report.examinations.latestResult.averagePercentage == null ? "—" : `${report.examinations.latestResult.averagePercentage}%`} label="Class average"/>
            <PerformanceMetric styles={styles} value={report.examinations.latestResult.passRate == null ? "—" : `${report.examinations.latestResult.passRate}%`} label="Pass rate"/>
            <PerformanceMetric styles={styles} value={formatNumber(report.examinations.latestResult.students)} label="Students"/>
          </View><Text style={styles.resultFootnote}>{formatNumber(report.examinations.latestResult.passed)} passed · {formatNumber(report.examinations.latestResult.failed)} failed</Text></> : <Text style={styles.emptyText}>No published examination results yet.</Text>}
          
        </View>

        {isPrincipal ? <>
          <View style={[styles.panel, styles.adminPanel]}>
            <SectionHeader styles={styles} title="Priority review queue" subtitle="Evidence-based leadership prompts"/>
            {report.analytics?.leadershipInsights?.length ? report.analytics.leadershipInsights.map((item) => <View key={item.id} style={styles.principalInsightRow}>
              <View style={[styles.principalPriority, item.priority === "high" && styles.principalPriorityHigh]}><Text style={[styles.principalPriorityText, item.priority === "high" && styles.principalPriorityTextHigh]}>{item.priority === "high" ? "PRIORITY" : "REVIEW"}</Text></View>
              <View style={{flex:1,gap:4}}><Text style={styles.examName}>{item.title}</Text><Text style={styles.detailText}>{item.detail}</Text>
                <TouchableOpacity style={styles.principalActionButton} onPress={() => setActiveTab(item.destination === "Fees & Payments" ? "fees" : item.destination === "Examinations" ? "examinations" : "attendance")}><Text style={styles.principalActionText}>{item.actionLabel} →</Text></TouchableOpacity>
              </View>
            </View>) : <Text style={styles.emptyText}>No priority review prompts at this time. Continue routine monitoring.</Text>}
            <Text style={styles.resultFootnote}>{report.analytics?.leadershipInsightsMethodology || "Review prompts are based on published records and explicit thresholds, not automated decisions."}</Text>
          </View>

          <View style={[styles.panel, styles.adminPanel]}>
            <SectionHeader styles={styles} title="Explainable projections" subtitle="Low-confidence month-to-date run rates"/>
            <View style={styles.principalForecastRow}>
              <View style={{flex:1,gap:4}}><Text style={styles.metricNote}>Month-end net fee collection</Text><Text style={styles.principalForecastValue}>{report.analytics?.forecasts?.feeCollection?.status === "available" ? formatMoney(report.analytics.forecasts.feeCollection.projectedMonthEndNet) : "Not enough data"}</Text><Text style={styles.metricNote}>{report.analytics?.forecasts?.feeCollection?.status === "available" ? report.analytics.forecasts.feeCollection.caveat : report.analytics?.forecasts?.feeCollection?.reason}</Text></View>
            </View>
            <View style={styles.principalForecastRow}>
              <View style={{flex:1,gap:4}}><Text style={styles.metricNote}>Month-end new enrollments</Text><Text style={styles.principalForecastValue}>{report.analytics?.forecasts?.enrollment?.status === "available" ? formatNumber(report.analytics.forecasts.enrollment.projectedMonthEndEnrollments) : "Not enough data"}</Text><Text style={styles.metricNote}>{report.analytics?.forecasts?.enrollment?.status === "available" ? report.analytics.forecasts.enrollment.caveat : report.analytics?.forecasts?.enrollment?.reason}</Text></View>
            </View>
            <View style={styles.principalForecastRow}>
              <Text style={styles.metricNote}>Academic outcome · next assessment</Text>
              {report.analytics?.forecasts?.academicOutcomes?.status === "available" && report.analytics.forecasts.academicOutcomes.classesProjected?.length
                ? report.analytics.forecasts.academicOutcomes.classesProjected.map((item) => <View key={String(item.classId)} style={{paddingVertical:8,gap:3}}><Text style={styles.examName}>{item.className}: {item.projectedNextAveragePercentage}%</Text><Text style={styles.metricNote}>Latest {item.latestAveragePercentage}% · {item.observedExaminations} comparable exams · {item.confidence} confidence</Text></View>)
                : <Text style={styles.metricNote}>{report.analytics?.forecasts?.academicOutcomes?.reason || "At least three published examinations with marks in the same class are required."}</Text>}
            </View>
            <Text style={styles.resultFootnote}>{report.analytics?.forecasts?.academicOutcomes?.caveat || "Academic projections are descriptive extrapolations, not calibrated probabilities. Attendance review indicators are not individual absence probabilities."}</Text>
          </View>

          <View style={[styles.panel, styles.adminPanel]}>
            <SectionHeader styles={styles} title="Class performance" subtitle="Latest published result for each class · lowest averages first"/>
            {report.analytics?.classPerformance?.length ? report.analytics.classPerformance.map((item) => <View key={String(item.examinationId)} style={styles.principalCompareRow}><View style={{flex:1,gap:3}}><Text style={styles.examName}>{item.className}</Text><Text style={styles.metricNote}>{item.examination} · {formatNumber(item.studentsAssessed)} students</Text></View><View style={styles.principalCompareMetric}><Text style={styles.principalCompareValue}>{item.averagePercentage}%</Text><Text style={styles.metricNote}>{item.passRate}% pass</Text></View></View>) : <Text style={styles.emptyText}>Published class results will appear here.</Text>}
          </View>

          <View style={[styles.panel, styles.adminPanel]}>
            <SectionHeader styles={styles} title="Subject performance" subtitle="Latest published examination per class · weakest averages first"/>
            {report.analytics?.subjectPerformance?.length ? report.analytics.subjectPerformance.map((item) => <View key={String(item.subjectId)} style={styles.principalCompareRow}><View style={{flex:1,gap:3}}><Text style={styles.examName}>{item.subjectName}</Text><Text style={styles.metricNote}>{formatNumber(item.studentsAssessed)} marks · {formatNumber(item.classesRepresented)} classes</Text></View><View style={styles.principalCompareMetric}><Text style={styles.principalCompareValue}>{item.averagePercentage}%</Text><Text style={styles.metricNote}>{item.passRate}% pass</Text></View></View>) : <Text style={styles.emptyText}>Subject results will appear after marks are published.</Text>}
          </View>

          <View style={[styles.panel, styles.adminPanel]}>
            <SectionHeader styles={styles} title="Academic support watchlist" subtitle="Latest published examination per class · active enrollments"/>
            {report.analytics?.academicSupport?.students?.length ? report.analytics.academicSupport.students.map((item) => <View key={String(item.enrollmentId)} style={styles.principalCompareRow}><View style={{flex:1,gap:3}}><Text style={styles.examName}>{item.name}</Text><Text style={styles.metricNote}>{item.className}{item.sectionName ? " · " + item.sectionName : ""} · {item.reviewReason}</Text></View><View style={styles.principalCompareMetric}><Text style={styles.principalCompareValue}>{item.averagePercentage}%</Text><Text style={styles.metricNote}>{item.failedSubjects} failed</Text></View></View>) : <Text style={styles.emptyText}>No currently active students meet the academic review criteria, or published marks are not yet available.</Text>}
            <Text style={styles.resultFootnote}>{report.analytics?.academicSupport?.criteria || "Descriptive published-result review list, not a prediction."}</Text>
            <TouchableOpacity style={styles.secondaryButton} onPress={() => setActiveTab("students")}><Text style={styles.secondaryButtonText}>Review students →</Text></TouchableOpacity>
          </View>

          <View style={[styles.panel, styles.adminPanel]}>
            <SectionHeader styles={styles} title="Attendance support watchlist" subtitle="Active students below 75% over the last 30 days"/>
            {report.analytics?.attendanceRisk?.students?.length ? report.analytics.attendanceRisk.students.map((item) => <View key={String(item.studentId)} style={styles.principalCompareRow}><View style={{flex:1,gap:3}}><Text style={styles.examName}>{item.name}</Text><Text style={styles.metricNote}>{item.className}{item.sectionName ? " · " + item.sectionName : ""} · {item.admissionNumber}</Text></View><View style={styles.principalCompareMetric}><Text style={styles.principalCompareValue}>{item.attendanceRate}%</Text><Text style={styles.metricNote}>{item.recordedDays} days</Text></View></View>) : <Text style={styles.emptyText}>No students currently meet the attendance review criteria, or there is not enough recorded data.</Text>}
            <TouchableOpacity style={styles.secondaryButton} onPress={() => setActiveTab("attendance")}><Text style={styles.secondaryButtonText}>Review attendance →</Text></TouchableOpacity>
          </View>
                  <View style={[styles.panel, styles.adminPanel]}>
            <SectionHeader styles={styles} title="Data Coverage & Readiness" subtitle="Source records available for this academic year"/>
            {[
              { key: "academic", title: "Academic records", data: report.analytics?.dataCoverage?.academic, rows: [["Published exams", "publishedExaminations"], ["Marks recorded", "marksRecorded"], ["Exam subjects", "examSubjects"]] },
              { key: "attendance", title: "Attendance coverage", data: report.analytics?.dataCoverage?.attendance, rows: [["Active enrollments", "activeEnrollments"], ["Records · 30 days", "attendanceRecordsLast30Days"], ["Students meeting 5-day minimum", "studentsMeetingFiveDayMinimum"], ["Coverage %", "coveragePercentage"]] },
              { key: "finance", title: "Finance records", data: report.analytics?.dataCoverage?.finance, rows: [["Invoices", "invoices"], ["Payments · 6 months", "paymentsLastSixMonths"], ["Payments · current month", "paymentsCurrentMonth"], ["Reconciliation", "reconciliation"]] },
              { key: "enrollment", title: "Enrollment activity", data: report.analytics?.dataCoverage?.enrollment, rows: [["Active enrollments", "activeEnrollments"], ["New · 6 months", "newEnrollmentsLastSixMonths"], ["Forecast minimum", "minimumForRunRate"]] },
            ].map((item) => <View key={item.key} style={styles.principalReadinessCard}>
              <View style={styles.principalReadinessHeader}><Text style={styles.examName}>{item.title}</Text><Text style={[styles.principalReadinessStatus, item.data?.status === "ready" && styles.principalReadinessReady, (item.data?.status === "no_records" || item.data?.status === "attention_required") && styles.principalReadinessMissing]}>{item.data?.status === "ready" ? "READY" : item.data?.status === "available" ? "AVAILABLE" : item.data?.status === "no_records" ? "NO RECORDS" : item.data?.status === "attention_required" ? "RECONCILE" : "NEEDS DATA"}</Text></View>
              <Text style={styles.metricNote}>{item.data?.detail || "Coverage information is not available."}</Text>
              <View style={styles.principalReadinessMetrics}>{item.rows.map(([label, field]) => <View key={field} style={{flex:1,gap:3}}><Text style={styles.metricNote}>{label}</Text><Text style={styles.principalCompareValue}>{item.data?.[field] == null ? "—" : item.data[field] === "matched" ? "Matched" : item.data[field] === "attention_required" ? "Review" : formatNumber(item.data[field])}</Text></View>)}</View>
            </View>)}
            <Text style={styles.resultFootnote}>Readiness reflects record coverage, not school quality. Complete missing records in their source modules.</Text>
          </View>
        </> : null}

        {isPrincipal ? <>
          <View style={[styles.panel, styles.adminPanel]}>
            <SectionHeader styles={styles} title="Academic progress" subtitle="Average outcomes across published examinations"/>
            {report.analytics?.performanceTrend?.length ? <View style={styles.chart}>
              {report.analytics.performanceTrend.map((item) => {
                const max = Math.max(1, ...report.analytics.performanceTrend.map((entry) => entry.averagePercentage || 0));
                const height = Math.max(6, ((item.averagePercentage || 0) / max) * 100);
                return <View style={styles.chartColumn} key={String(item.examinationId)}>
                  <Text style={styles.chartValue}>{item.averagePercentage == null ? "—" : String(item.averagePercentage) + "%"}</Text>
                  <View style={styles.chartTrack}><View style={[styles.chartBar, { height: String(height) + "%" }]} /></View>
                  <Text style={styles.chartMonth} numberOfLines={1}>{item.examination}</Text>
                </View>;
              })}
            </View> : <Text style={styles.emptyText}>More published examinations are needed to show an academic trend.</Text>}
          </View>

          <View style={[styles.panel, styles.adminPanel]}>
            <SectionHeader styles={styles} title="Fee collection trend" subtitle="Net posted payments by month"/>
            <View style={styles.performanceRow}><PerformanceMetric styles={styles} value={report.fees?.collectionRate == null ? "—" : String(report.fees.collectionRate) + "%"} label="Invoice collection rate"/></View>
            {report.analytics?.feeTrend?.length ? <View style={styles.chart}>
              {report.analytics.feeTrend.map((item) => {
                const max = Math.max(1, ...report.analytics.feeTrend.map((entry) => Math.max(0, entry.net || 0)));
                const height = Math.max(6, (Math.max(0, item.net || 0) / max) * 100);
                const month = new Date(String(item.month) + "-01T00:00:00Z").toLocaleDateString("en", { month: "short", timeZone: "UTC" });
                return <View style={styles.chartColumn} key={item.month}>
                  <Text style={styles.chartValue}>{formatMoney(item.net)}</Text>
                  <View style={styles.chartTrack}><View style={[styles.chartBar, { height: String(height) + "%" }]} /></View>
                  <Text style={styles.chartMonth}>{month}</Text>
                </View>;
              })}
            </View> : <Text style={styles.emptyText}>No fee payment activity in the recent six-month window.</Text>}
            <Text style={styles.resultFootnote}>Net posted payments account for recorded reversals. Collection rate compares invoice paid amounts with total invoiced amounts.</Text>
          </View>

          <View style={[styles.panel, styles.adminPanel]}>
            <SectionHeader styles={styles} title="Attendance early warning" subtitle="Last 30 days · cohort-level signal"/>
            {report.analytics?.attendanceRisk?.studentsAssessed > 0 ? <>
              <View style={styles.principalRiskSummary}><Text style={styles.principalRiskPercentage}>{report.analytics.attendanceRisk.cohortRiskPercentage}%</Text><Text style={styles.metricNote}>of assessed students are below the 75% attendance threshold</Text></View>
              <View style={styles.principalRiskDetails}><Text style={styles.metricNote}>{formatNumber(report.analytics.attendanceRisk.studentsBelowThreshold)} students flagged</Text><Text style={styles.metricNote}>{formatNumber(report.analytics.attendanceRisk.studentsAssessed)} assessed</Text></View>
            </> : <Text style={styles.emptyText}>Insufficient attendance history. A student needs at least five recorded days to be included.</Text>}
            <Text style={styles.resultFootnote}>{report.analytics?.riskMethodology || "This is a cohort-level review signal based on recorded attendance, not a prediction of future absence."}</Text>
          </View>

          <View style={[styles.panel, styles.adminPanel]}>
            <SectionHeader styles={styles} title="Enrollment momentum" subtitle="New enrollment records by month"/>
            {report.analytics?.enrollmentTrend?.length ? report.analytics.enrollmentTrend.map((item) => <View key={item.month} style={styles.principalMomentumRow}>
              <Text style={styles.metricNote}>{new Date(String(item.month) + "-01T00:00:00Z").toLocaleDateString("en", { month: "short", year: "numeric", timeZone: "UTC" })}</Text>
              <Text style={styles.principalCompareValue}>{formatNumber(item.newEnrollments)}</Text>
            </View>) : <Text style={styles.emptyText}>No new enrollment records in the recent six-month window.</Text>}
          </View>
        </> : null}
        <SectionHeader styles={styles} title="Quick access" subtitle="Your school management tools" />
        <View style={[styles.quickGrid, styles.adminQuickGrid]}>
          {(isPrincipal ? [{key:"students",label:"Students",icon:"users"},{key:"attendance",label:"Attendance",icon:"check"},{key:"examinations",label:"Examinations",icon:"file"},{key:"fees",label:"Fees & payments",icon:"wallet"},{key:"reports",label:"Reports & analytics",icon:"activity"},{key:"communications",label:"Communications",icon:"message-circle"}] : [{key:"students",label:"Students",icon:"users"},{key:"attendance",label:"Attendance",icon:"check"},{key:"fees",label:"Fees & payments",icon:"wallet"},{key:"staff",label:"Teachers & staff",icon:"graduation"},{key:"timetable",label:"Timetable",icon:"calendar"},{key:"enrollments",label:"Enrollments",icon:"clipboard-list"},{key:"examinations",label:"Examinations",icon:"file"},{key:"communications",label:"Communications",icon:"message-circle"}]).map((item) => <TouchableOpacity key={item.key} style={[styles.quickCard, styles.adminQuickCard]} onPress={() => setActiveTab(item.key)}><View style={styles.quickIcon}><MobileIcon name={item.icon} size={19} color={colors.primary}/></View><Text style={styles.quickLabel}>{item.label}</Text><Text style={styles.quickArrow}>→</Text></TouchableOpacity>)}
        </View>
        <View style={styles.dashboardFooter}><Text>Updated {report.generatedAt ? new Date(report.generatedAt).toLocaleTimeString() : "recently"}</Text><Text>{formatNumber(report.examinations?.published)} published exams</Text></View>
      </> : null}
      </>}
    </ScrollView>) : activeTab === "fees" ? <FeesScreen onHome={onHome}/> : activeTab === "examinations" ? <ExaminationsScreen onHome={onHome}/> : activeTab === "reports" ? <ReportsScreen onHome={onHome}/> : activeTab === "certificates" ? <CertificatesScreen onHome={onHome}/> : activeTab === "documents" ? <StudentDocumentsScreen onHome={onHome}/> : activeTab === "enrollments" ? <EnrollmentsScreen onHome={() => setActiveTab("home")}/> : activeTab === "students" ? <StudentsScreen onHome={onHome} onAddStudent={() => setActiveTab("admission")}/> : activeTab === "admission" ? <StudentAdmissionScreen onCancel={() => setActiveTab("students")} onComplete={() => { setActiveTab("students"); loadDashboard(true); }}/> : activeTab === "timetable" ? <TimetableScreen user={user} onHome={onHome}/> : activeTab === "teacher" ? <TeacherWorkspaceScreen/> : activeTab === "communications" ? <ScrollView contentContainerStyle={styles.scrollContent}><StaffCommunicationsScreen/></ScrollView> : <ScrollView contentContainerStyle={styles.scrollContent}>
      {
       activeTab === "attendance" ? <AttendanceScreen onHome={onHome}/> :
       activeTab === "staff" ? <StaffScreen onHome={onHome}/> :
       <View style={styles.profileCard}><View style={styles.profileLarge}><Text style={styles.profileLargeText}>{fullName.split(/\s+/).map((part) => part[0]).join("").slice(0, 2).toUpperCase()}</Text></View><Text style={styles.profileName}>{fullName}</Text><Text style={styles.profileRole}>{role}</Text><Text style={styles.profileSchool}>School ERP mobile account</Text>
        {isPrincipal ? <>
          <View style={styles.moreGroup}>
            <SectionHeader styles={styles} title="Leadership & review" subtitle="Institutional decision-support workspaces"/>
            <TouchableOpacity style={styles.secondaryButton} onPress={() => setActiveTab("examinations")}><Text style={styles.secondaryButtonText}>Examinations & academic outcomes</Text></TouchableOpacity>
            <TouchableOpacity style={styles.secondaryButton} onPress={() => setActiveTab("reports")}><Text style={styles.secondaryButtonText}>Reports & analytics</Text></TouchableOpacity>
            <TouchableOpacity style={styles.secondaryButton} onPress={() => setActiveTab("attendance")}><Text style={styles.secondaryButtonText}>Attendance review</Text></TouchableOpacity>
            <TouchableOpacity style={styles.secondaryButton} onPress={() => setActiveTab("students")}><Text style={styles.secondaryButtonText}>Student support & directory</Text></TouchableOpacity>
          </View>
          <View style={styles.moreGroup}>
            <SectionHeader styles={styles} title="School oversight" subtitle="Operational modules available to leadership"/>
            <TouchableOpacity style={styles.secondaryButton} onPress={() => setActiveTab("fees")}><Text style={styles.secondaryButtonText}>Fees & payments</Text></TouchableOpacity>
            <TouchableOpacity style={styles.secondaryButton} onPress={() => setActiveTab("staff")}><Text style={styles.secondaryButtonText}>Teachers & staff</Text></TouchableOpacity>
            <TouchableOpacity style={styles.secondaryButton} onPress={() => setActiveTab("communications")}><Text style={styles.secondaryButtonText}>Staff communications</Text></TouchableOpacity>
            <TouchableOpacity style={styles.secondaryButton} onPress={() => setActiveTab("timetable")}><Text style={styles.secondaryButtonText}>Timetable</Text></TouchableOpacity>
          </View>
        </> : isSchoolAdministrator ? <>
          <View style={styles.moreGroup}>
            <SectionHeader styles={styles} title="People & records" subtitle="Manage the school community and class placements"/>
            <TouchableOpacity style={styles.secondaryButton} onPress={() => setActiveTab("students")}><Text style={styles.secondaryButtonText}>Student directory</Text></TouchableOpacity>
            <TouchableOpacity style={styles.secondaryButton} onPress={() => setActiveTab("staff")}><Text style={styles.secondaryButtonText}>Teachers & staff</Text></TouchableOpacity>
            <TouchableOpacity style={styles.secondaryButton} onPress={() => setActiveTab("documents")}><Text style={styles.secondaryButtonText}>Student documents</Text></TouchableOpacity>
            <Text style={styles.metricNote}>Guardian records and user account administration are available in the full web workspace.</Text>
            <TouchableOpacity style={styles.secondaryButton} onPress={() => setActiveTab("enrollments")}><Text style={styles.secondaryButtonText}>Enrollments & class placements</Text></TouchableOpacity>
            <Text style={styles.metricNote}>Academic years, terms, classes, sections, subjects and teacher assignments are managed in the full web administration workspace.</Text>
          </View>
          <View style={styles.moreGroup}>
            <SectionHeader styles={styles} title="Finance" subtitle="Core school fee collection"/>
            <TouchableOpacity style={styles.secondaryButton} onPress={() => setActiveTab("fees")}><Text style={styles.secondaryButtonText}>Fees & Payments</Text></TouchableOpacity>
          </View>
          <View style={styles.moreGroup}>
            <SectionHeader styles={styles} title="School operations" subtitle="Daily administration and academic delivery"/>
            <TouchableOpacity style={styles.secondaryButton} onPress={() => setActiveTab("attendance")}><Text style={styles.secondaryButtonText}>Attendance register</Text></TouchableOpacity>
            <TouchableOpacity style={styles.secondaryButton} onPress={() => setActiveTab("timetable")}><Text style={styles.secondaryButtonText}>Timetable</Text></TouchableOpacity>
            <TouchableOpacity style={styles.secondaryButton} onPress={() => setActiveTab("communications")}><Text style={styles.secondaryButtonText}>Staff communications</Text></TouchableOpacity>
            <Text style={styles.metricNote}>School announcements and messaging oversight are managed from the web administration workspace.</Text>
            <TouchableOpacity style={styles.secondaryButton} onPress={() => setActiveTab("examinations")}><Text style={styles.secondaryButtonText}>Examinations & results</Text></TouchableOpacity>
            <TouchableOpacity style={styles.secondaryButton} onPress={() => setActiveTab("reports")}><Text style={styles.secondaryButtonText}>Reports & analytics</Text></TouchableOpacity>
            <TouchableOpacity style={styles.secondaryButton} onPress={() => setActiveTab("certificates")}><Text style={styles.secondaryButtonText}>Certificates & reports</Text></TouchableOpacity>

          </View>
         </> : null}<TouchableOpacity style={styles.signOutButton} onPress={signOut}><Text style={styles.signOutText}>Sign out</Text><Text style={styles.signOutArrow}>→</Text></TouchableOpacity></View>}
    </ScrollView>}

    </Animated.View>

    {!isStudentAccount ? <View style={[styles.bottomNav, { paddingBottom: Math.max(insets.bottom, 8) }]}>
      {visibleTabs.map((tab) => <TouchableOpacity key={tab.key} style={styles.navItem} onPress={() => setActiveTab(tab.key)} accessibilityRole="tab" accessibilityLabel={tab.label} accessibilityState={{ selected: activeTab === tab.key }}><View style={[styles.navIcon, activeTab === tab.key && styles.navIconActive]}><MobileIcon name={tab.icon} size={19} color={activeTab === tab.key ? colors.primary : colors.muted}/></View><Text style={[styles.navLabel, activeTab === tab.key && styles.navLabelActive]}>{tab.label}</Text>{activeTab === tab.key ? <View style={styles.navIndicator}/> : null}</TouchableOpacity>)}
    </View> : null}
  </AppScreen>;
}

function LegendRow({ styles, color, label, value }) { return <View style={styles.legendRow}><View style={[styles.legendDot, { backgroundColor: color }]} /><Text style={styles.legendLabel}>{label}</Text><Text style={styles.legendValue}>{formatNumber(value)}</Text></View>; }
function PerformanceMetric({ styles, value, label }) { return <View style={styles.performanceMetric}><Text style={styles.performanceValue}>{value}</Text><Text style={styles.performanceLabel}>{label}</Text></View>; }

const createStyles = (colors) => StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },
  topHeader: { paddingHorizontal: spacing.lg, paddingTop: spacing.md, paddingBottom: spacing.md, flexDirection: "row", alignItems: "center", justifyContent: "space-between", backgroundColor: colors.background },
  brand: { flexDirection: "row", alignItems: "center", gap: spacing.md },
  brandMark: { width: 46, height: 46, borderRadius: 14, backgroundColor: colors.primary, alignItems: "center", justifyContent: "center" },
  brandMarkText: { color: colors.white, fontWeight: "900", fontSize: 15 },
  brandLogo: { width: 46, height: 46, borderRadius: 14, backgroundColor: colors.surface },
  brandName: { color: colors.ink, fontWeight: "900", letterSpacing: 1.6, fontSize: 14 },
  brandCaption: { color: colors.muted, letterSpacing: 1.1, fontSize: 9, marginTop: 3, fontWeight: "700" },
  profileButton: { width: 42, height: 42, borderRadius: 21, backgroundColor: colors.primarySoft, borderWidth: 1, borderColor: colors.border, alignItems: "center", justifyContent: "center" },
  profileInitials: { color: colors.primary, fontWeight: "800" },
  scrollContent: { paddingHorizontal: spacing.lg, paddingBottom: 24, gap: spacing.lg },
  welcomeBlock: { paddingTop: spacing.md, gap: spacing.sm },
  kicker: { color: colors.accent, fontWeight: "900", letterSpacing: 1.4, fontSize: 11 },
  welcomeTitle: { color: colors.ink, fontSize: 29, fontWeight: "900", letterSpacing: -0.8 },
  welcomeText: { color: colors.inkSoft, fontSize: 14, lineHeight: 22 },
  yearPill: { alignSelf: "flex-start", flexDirection: "row", alignItems: "center", gap: 8, backgroundColor: colors.primarySoft, paddingVertical: 8, paddingHorizontal: 12, borderRadius: radius.pill, marginTop: 4 },
  yearDot: { width: 7, height: 7, borderRadius: 4, backgroundColor: colors.success },
  yearText: { color: colors.primary, fontWeight: "700", fontSize: 12 },
  sectionHeader: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginTop: 2, marginBottom: 2 },
  sectionTitle: { color: colors.ink, fontSize: 19, fontWeight: "850" },
  sectionSubtitle: { color: colors.muted, fontSize: 12, marginTop: 4 },
  sectionAction: { color: colors.primary, fontWeight: "700", fontSize: 12 },
  metricsGrid: { flexDirection: "row", flexWrap: "wrap", gap: 10 },
  metricCard: { width: "48%", flexGrow: 1, minHeight: 142, backgroundColor: colors.surface, borderColor: colors.border, borderWidth: 1, borderRadius: 17, padding: 16, gap: 6 },
  adminWelcomeBlock: { marginTop: 2, padding: 22, borderRadius: 20, backgroundColor: colors.primary, borderWidth: 1, borderColor: colors.primaryStrong, overflow: "hidden" },
  adminPulse: { borderRadius: 20, overflow: "hidden", backgroundColor: colors.primaryStrong, borderWidth: 1, borderColor: colors.primary },
  adminPulseMain: { padding: 21, backgroundColor: colors.primary },
  adminPulseKicker: { color: "#C7D3FF", fontSize: 9, fontWeight: "900", letterSpacing: 1.5 },
  adminPulseRate: { color: "#FFFFFF", fontSize: 48, fontWeight: "900", letterSpacing: -1.5, marginTop: 8 },
  adminPulseCaption: { color: "#D7E0FF", fontSize: 12, marginTop: 1 },
  adminPulseBreakdown: { flexDirection: "row", gap: 26, marginTop: 20 },
  adminPulseValue: { color: "#FFFFFF", fontSize: 16, fontWeight: "900" },
  adminPulseLabel: { color: "#D7E0FF", fontSize: 10, marginTop: 3 },
  adminPulseFinance: { paddingHorizontal: 21, paddingVertical: 17, backgroundColor: colors.primaryStrong, borderTopWidth: 1, borderTopColor: colors.border },
  adminPulseMoney: { color: "#FFFFFF", fontSize: 25, fontWeight: "900", marginTop: 7 },
  adminPulseOutstanding: { color: "#D0DAFE", fontSize: 11, marginTop: 4 },
  adminKicker: { color: colors.white },
  adminWelcomeTitle: { color: "#FFFFFF" },
  adminWelcomeText: { color: colors.white },
  adminYearPill: { backgroundColor: "rgba(255,255,255,0.16)", borderWidth: 1, borderColor: "rgba(255,255,255,0.22)" },
  adminYearText: { color: "#FFFFFF" },
  adminMetricsGrid: { gap: 11 },
  adminMetricCard: { minHeight: 154, padding: 16, borderRadius: 16, borderColor: "#E4EAF5", shadowColor: "#24365E", shadowOpacity: 0.07, shadowRadius: 12, shadowOffset: { width: 0, height: 5 }, elevation: 2 },
  adminMetricIcon: { borderRadius: 12 },
  adminPanel: { borderRadius: 17, padding: 18, shadowColor: "#24365E", shadowOpacity: 0.055, shadowRadius: 14, shadowOffset: { width: 0, height: 5 }, elevation: 2 },
  adminQuickGrid: { flexWrap: "wrap" },
  adminQuickCard: { minWidth: "46%", borderRadius: 13, padding: 14 },
  metricIcon: { width: 34, height: 34, borderRadius: 10, alignItems: "center", justifyContent: "center", marginBottom: 3 },
  metricIconText: { fontSize: 17, fontWeight: "800", color: colors.primary },
  metricLabel: { color: colors.muted, fontSize: 12, fontWeight: "750" },
  metricValue: { color: colors.ink, fontSize: 22, fontWeight: "900" },
  metricNote: { color: colors.muted, fontSize: 10, lineHeight: 14 },
  panel: { backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border, borderRadius: 20, padding: spacing.lg, gap: spacing.md },
  attendanceSummary: { flexDirection: "row", alignItems: "center", gap: spacing.lg },
  attendanceMain: { flex: 1, backgroundColor: colors.primarySoft, borderRadius: radius.md, padding: 16, alignItems: "center" },
  attendancePercentage: { color: colors.primary, fontSize: 28, fontWeight: "900" },
  attendanceCaption: { color: colors.muted, fontSize: 11, marginTop: 4 },
  attendanceLegend: { flex: 1, gap: 10 },
  legendRow: { flexDirection: "row", alignItems: "center", gap: 7 },
  legendDot: { width: 8, height: 8, borderRadius: 4 },
  legendLabel: { flex: 1, color: colors.muted, fontSize: 12 },
  legendValue: { color: colors.ink, fontWeight: "800", fontSize: 12 },
  chart: { height: 160, flexDirection: "row", alignItems: "flex-end", justifyContent: "space-between", gap: 5, paddingTop: 6 },
  chartColumn: { flex: 1, alignItems: "center", justifyContent: "flex-end", height: "100%", gap: 5 },
  chartValue: { color: colors.muted, fontSize: 9 },
  chartTrack: { flex: 1, width: "65%", maxWidth: 22, backgroundColor: colors.primarySoft, borderRadius: 8, justifyContent: "flex-end", overflow: "hidden" },
  chartBar: { backgroundColor: colors.primary, width: "100%", borderRadius: 8 },
  chartMonth: { color: colors.muted, fontSize: 10 },
  emptyText: { color: colors.muted, fontSize: 13, lineHeight: 20 },
  examName: { color: colors.ink, fontSize: 15, fontWeight: "800" },
  performanceRow: { flexDirection: "row", gap: 8 },
  performanceMetric: { flex: 1, backgroundColor: colors.background, borderRadius: radius.md, padding: 10, alignItems: "center" },
  performanceValue: { color: colors.primary, fontSize: 18, fontWeight: "900" },
  performanceLabel: { color: colors.muted, fontSize: 10, textAlign: "center", marginTop: 4 },
  resultFootnote: { color: colors.muted, fontSize: 11 },
  enrollmentSummary: { borderTopWidth: 1, borderTopColor: colors.border, paddingTop: spacing.md, gap: 9 },
  enrollmentTitle: { color: colors.ink, fontWeight: "800", fontSize: 13, marginBottom: 2 },
  enrollmentRow: { flexDirection: "row", justifyContent: "space-between" },
  enrollmentValue: { color: colors.ink, fontWeight: "800" },
  quickGrid: { flexDirection: "row", gap: 8 },
  quickCard: { flex: 1, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border, borderRadius: radius.md, padding: 12, gap: 8 },
  quickIcon: { fontSize: 20, color: colors.primary },
  quickLabel: { color: colors.ink, fontSize: 11, fontWeight: "800" },
  quickArrow: { color: colors.accent, fontWeight: "900" },
  dashboardFooter: { flexDirection: "row", justifyContent: "space-between", paddingVertical: 8 },
  dashboardFooterText: { color: colors.muted, fontSize: 10 },
  principalInsightRow: { flexDirection: "row", alignItems: "flex-start", gap: 10, paddingVertical: 12, borderTopWidth: 1, borderTopColor: colors.border },
  principalPriority: { paddingVertical: 5, paddingHorizontal: 7, borderRadius: 6, backgroundColor: colors.primarySoft },
  principalPriorityHigh: { backgroundColor: colors.danger + "18" },
  principalPriorityText: { color: colors.primary, fontSize: 9, fontWeight: "900" },
  principalPriorityTextHigh: { color: colors.danger },
  principalActionButton: { alignSelf: "flex-start", marginTop: 4, paddingVertical: 7, paddingHorizontal: 10, borderWidth: 1, borderColor: colors.border, borderRadius: 8 },
  principalActionText: { color: colors.primary, fontSize: 11, fontWeight: "800" },
  principalForecastRow: { paddingVertical: 12, borderTopWidth: 1, borderTopColor: colors.border },
  principalForecastValue: { color: colors.ink, fontSize: 21, fontWeight: "900" },
  principalCompareRow: { flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 12, borderTopWidth: 1, borderTopColor: colors.border },
  principalCompareMetric: { alignItems: "flex-end", gap: 3 },
  principalRiskSummary: { flexDirection: "row", alignItems: "center", gap: 14, paddingVertical: 12 },
  principalRiskPercentage: { color: colors.ink, fontSize: 34, fontWeight: "900" },
  principalRiskDetails: { flexDirection: "row", justifyContent: "space-between", gap: 12, paddingVertical: 10, borderTopWidth: 1, borderBottomWidth: 1, borderColor: colors.border },
  principalMomentumRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: colors.border },
  principalCompareValue: { color: colors.primary, fontSize: 17, fontWeight: "900" },
  principalReadinessCard: { paddingVertical: 12, borderTopWidth: 1, borderTopColor: colors.border, gap: 8 },
  principalReadinessHeader: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 },
  principalReadinessStatus: { color: colors.muted, fontSize: 9, fontWeight: "900", paddingVertical: 4, paddingHorizontal: 7, borderRadius: 10, overflow: "hidden", backgroundColor: colors.surfaceMuted },
  principalReadinessReady: { color: colors.success, backgroundColor: colors.success + "18" },
  principalReadinessMissing: { color: colors.danger, backgroundColor: colors.danger + "18" },
  principalReadinessMetrics: { flexDirection: "row", gap: 8, paddingTop: 8, borderTopWidth: 1, borderTopColor: colors.border },
  teacherPeriod: { flexDirection: "row", gap: 12, paddingVertical: 12, borderTopWidth: 1, borderTopColor: colors.border },
  teacherTime: { width: 105, gap: 4 },
  teacherPeriodTime: { color: colors.primary, fontSize: 12, fontWeight: "900" },
  detailText: { color: colors.muted, fontSize: 12 },
  teacherTimetableButton: { backgroundColor: colors.primary, borderRadius: radius.md, padding: 16, alignItems: "center" },
  teacherTimetableText: { color: colors.white, fontWeight: "800" },
  stateCard: { backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border, borderRadius: radius.md, padding: 24, alignItems: "center", gap: 10 },
  stateText: { color: colors.muted, fontSize: 13 },
  errorCard: { backgroundColor: "#FDECEC", borderRadius: radius.md, padding: 16, gap: 10 },
  errorText: { color: colors.danger, fontSize: 13 },
  retryButton: { alignSelf: "flex-start", paddingHorizontal: 12, paddingVertical: 8, backgroundColor: colors.surface, borderRadius: 8 },
  retryText: { color: colors.primary, fontWeight: "800" },
  moreGroup: { gap: spacing.sm },
  parentTabs: { flexDirection: "row", gap: 6, backgroundColor: colors.surface, borderRadius: radius.md, padding: 5 },
  parentTab: { flex: 1, alignItems: "center", paddingVertical: 10, borderRadius: radius.sm },
  parentTabActive: { backgroundColor: colors.primary },
  parentTabText: { color: colors.muted, fontSize: 11, fontWeight: "800" },
  parentTabTextActive: { color: colors.white },
  comingSoon: { alignItems: "center", backgroundColor: colors.surface, borderColor: colors.border, borderWidth: 1, borderRadius: radius.lg, padding: 28, gap: 14, marginTop: 30 },
  comingIcon: { width: 64, height: 64, backgroundColor: colors.primary, borderRadius: 20, alignItems: "center", justifyContent: "center" },
  comingIconText: { color: colors.white, fontWeight: "900", fontSize: 20 },
  comingTitle: { color: colors.ink, fontSize: 22, fontWeight: "900", textAlign: "center" },
  comingDescription: { color: colors.muted, textAlign: "center", fontSize: 14, lineHeight: 22 },
  secondaryButton: { backgroundColor: colors.primarySoft, paddingVertical: 12, paddingHorizontal: 18, borderRadius: radius.md },
  secondaryButtonText: { color: colors.primary, fontWeight: "800" },
  profileCard: { backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border, borderRadius: radius.lg, padding: 24, alignItems: "center", gap: 10, marginTop: 20 },
  profileLarge: { width: 76, height: 76, borderRadius: 38, backgroundColor: colors.primary, alignItems: "center", justifyContent: "center" },
  profileLargeText: { color: colors.white, fontSize: 24, fontWeight: "900" },
  profileName: { color: colors.ink, fontSize: 21, fontWeight: "900" },
  profileRole: { color: colors.primary, textTransform: "capitalize", fontWeight: "700" },
  profileSchool: { color: colors.muted, fontSize: 12 },
  signOutButton: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", width: "100%", backgroundColor: colors.primary, borderRadius: radius.md, padding: 16, marginTop: 18 },
  signOutText: { color: colors.white, fontWeight: "800", fontSize: 15 },
  signOutArrow: { color: colors.white, fontSize: 18, fontWeight: "900" },
  bottomNav: { flexDirection: "row", backgroundColor: colors.surface, borderTopWidth: 1, borderTopColor: colors.border, paddingTop: 8, paddingBottom: 4, paddingHorizontal: 6 },
  navItem: { flex: 1, alignItems: "center", gap: 3, paddingVertical: 5, position: "relative" },
  navIcon: { color: colors.muted, fontSize: 19, fontWeight: "800" },
  navIconActive: { color: colors.primary },
  navLabel: { color: colors.muted, fontSize: 10, fontWeight: "600" },
  navLabelActive: { color: colors.primary, fontWeight: "900" },
  navIndicator: { position: "absolute", top: -8, width: 22, height: 3, borderRadius: 2, backgroundColor: colors.primary },
});
