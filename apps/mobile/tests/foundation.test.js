import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { colors, elevation, motion, radius, spacing, typography } from '../src/theme/tokens.js';

const readJson = async (url) => JSON.parse(await readFile(url, 'utf8'));

test('mobile app uses Expo Router and SDK-compatible dependencies', async () => {
  const packageJson = await readJson(new URL('../package.json', import.meta.url));
  assert.equal(packageJson.main, 'expo-router/entry');
  assert.equal(packageJson.dependencies.expo, '~57.0.34');
  assert.equal(packageJson.dependencies['expo-router'], '~57.0.32');
  assert.equal(packageJson.dependencies['expo-constants'], '~57.0.25');
  assert.equal(packageJson.dependencies['expo-linking'], '~57.0.14');
  assert.equal(packageJson.dependencies['react-dom'], '19.2.3');
  assert.equal(packageJson.dependencies['expo-secure-store'], '~57.0.4');
  assert.equal(packageJson.dependencies['react-native-safe-area-context'], '5.7.0');
  assert.equal(packageJson.dependencies['react-native-screens'], '4.26.2');
});

test('Expo config registers Router and SecureStore with a stable deep-link scheme', async () => {
  const config = await readJson(new URL('../app.json', import.meta.url));
  assert.ok(config.expo.plugins.includes('expo-router'));
  assert.ok(config.expo.plugins.includes('expo-secure-store'));
  assert.equal(config.expo.scheme, 'schoolerp');
  assert.equal(config.expo.name, 'School ERP');
});

test('auth infrastructure and protected routes are present', async () => {
  const paths = [
    '../src/app/_layout.js',
    '../src/app/index.js',
    '../src/app/(auth)/_layout.js',
    '../src/app/(auth)/login.js',
    '../src/app/(app)/_layout.js',
    '../src/app/(app)/index.js',
    '../src/auth/AuthProvider.js',
    '../src/auth/secureStorage.js',
    '../src/services/apiClient.js',
    '../src/services/authService.js',
    '../src/config/environment.js',
    '../src/components/AppScreen.js',
    '../src/components/ParentMessagingScreen.js',
    '../src/components/TeacherMessagingScreen.js',
    '../src/components/TeacherAnnouncementsScreen.js',
  ];
  for (const path of paths) {
    const source = await readFile(new URL(path, import.meta.url), 'utf8');
    assert.ok(source.length > 0, path + ' should not be empty');
  }
});

test('mobile auth implementation uses secure refresh storage and mobile client type', async () => {
  const storage = await readFile(new URL('../src/auth/secureStorage.js', import.meta.url), 'utf8');
  const auth = await readFile(new URL('../src/services/authService.js', import.meta.url), 'utf8');
  const api = await readFile(new URL('../src/services/apiClient.js', import.meta.url), 'utf8');
  assert.match(storage, /expo-secure-store/);
  assert.match(auth, /clientType: "mobile"/);
  assert.ok(api.includes("Authorization:"));
  assert.ok(api.includes("Bearer"));
  assert.match(api, /refreshInFlight/);
  assert.match(api, /"X-Client-Type": "mobile"/);
});

test('mobile shared UI primitives are available with accessible interaction states', async () => {
  const paths = [
    '../src/components/ui/SurfaceCard.js',
    '../src/components/ui/StatusBadge.js',
    '../src/components/ui/FormField.js',
    '../src/components/ui/index.js',
  ];
  for (const path of paths) {
    const source = await readFile(new URL(path, import.meta.url), 'utf8');
    assert.ok(source.length > 0, path + ' should not be empty');
  }
  const platformScreen = await readFile(new URL('../src/components/PlatformAdminScreen.js', import.meta.url), 'utf8');
  assert.match(platformScreen, /SurfaceCard/);
  assert.match(platformScreen, /StatusBadge/);
  assert.match(platformScreen, /FadeIn/);
  const button = await readFile(new URL('../../../packages/design-system/native/PrimaryButton.js', import.meta.url), 'utf8');
  assert.match(button, /accessibilityRole="button"/);
  assert.match(button, /accessibilityState=/);
  assert.match(button, /ActivityIndicator/);
  assert.match(button, /variant = 'primary'/);
});

test('design tokens expose valid palette and scales', () => {
  assert.match(colors.primary, /^#[0-9A-F]{6}$/i);
  assert.match(colors.background, /^#[0-9A-F]{6}$/i);
  assert.ok(spacing.xxl > spacing.xl && spacing.xl > spacing.lg);
  assert.ok(radius.pill > radius.lg);
  assert.ok(typography.display > typography.xxl);
  assert.match(colors.teal, /^#[0-9A-F]{6}$/i);
  assert.match(colors.violet, /^#[0-9A-F]{6}$/i);
  assert.match(colors.infoSoft, /^#[0-9A-F]{6}$/i);
  assert.ok(radius.xl > radius.lg);
  assert.equal(typography.fontFamily, 'Manrope');
  assert.equal(typography.displayFontFamily, 'Plus Jakarta Sans');
  assert.ok(elevation.floating.elevation > elevation.card.elevation);
  assert.ok(motion.slow > motion.standard && motion.standard > motion.fast);
});


test('parent family workspace exposes the same teacher messaging API as web', async () => {
  const messaging = await readFile(new URL('../src/components/ParentMessagingScreen.js', import.meta.url), 'utf8');
  const app = await readFile(new URL('../src/app/(app)/index.js', import.meta.url), 'utf8');
  for (const endpoint of [
    '/messaging/unified/contacts',
    '/messaging/unified/conversations',
    '/messaging/unified/conversations/${conversation._id}/messages',
    '/messaging/unified/conversations/${conversation._id}/read',
  ]) {
    assert.ok(messaging.includes(endpoint), 'parent messaging should use ' + endpoint);
  }
  assert.match(messaging, /method: "POST"/);
  assert.match(messaging, /recipientUserId: teacherId/);
  assert.match(messaging, /studentId/);
  assert.match(app, /ParentMessagingScreen/);
  assert.match(app, /\["notices","Notices"\].*\["notifications","Notifications"\].*\["messages","Messages"\]/s);
});


test('teacher mobile workspace supports scoped parent conversation replies', async () => {
  const messaging = await readFile(new URL('../src/components/TeacherMessagingScreen.js', import.meta.url), 'utf8');
  const workspace = await readFile(new URL('../src/components/TeacherWorkspaceScreen.js', import.meta.url), 'utf8');
  for (const endpoint of [
    '/messaging/unified/conversations',
    '/messaging/unified/contacts',
    '/messaging/unified/conversations/${conversation._id}/messages',
    '/messaging/unified/conversations/${conversation._id}/read',
  ]) {
    assert.ok(messaging.includes(endpoint), 'teacher messaging should use ' + endpoint);
  }
  assert.match(messaging, /method: "POST"/);
  assert.match(messaging, /teacherUnreadCount/);
  assert.match(workspace, /TeacherMessagingScreen/);
  assert.match(workspace, /\["messages","Private messages"\]/);
});


test('teacher mobile announcements match the web announcement API and workspace', async () => {
  const announcements = await readFile(new URL('../src/components/TeacherAnnouncementsScreen.js', import.meta.url), 'utf8');
  const workspace = await readFile(new URL('../src/components/TeacherWorkspaceScreen.js', import.meta.url), 'utf8');
  for (const endpoint of ['/announcements', '/teacher-assignments?status=active', '/academic-years', '"/announcements/"+item._id+"/"+action']) {
    assert.ok(announcements.includes(endpoint), 'teacher announcements should use ' + endpoint);
  }
  assert.match(announcements, /audienceType/);
  assert.match(announcements, /method:\s*"POST"/);
  assert.match(announcements, /"publish"/);
  assert.match(announcements, /"archive"/);
  assert.match(workspace, /TeacherAnnouncementsScreen/);
  assert.match(workspace, /\["announcements","Announcements"\]/);
});

test('platform admin has a dedicated mobile workspace for cross-school directories', async () => {
  const screen = await readFile(new URL('../src/components/PlatformAdminScreen.js', import.meta.url), 'utf8');
  const app = await readFile(new URL('../src/app/(app)/index.js', import.meta.url), 'utf8');
  assert.match(app, /import \{ PlatformAdminScreen \}/);
  assert.match(app, /if \(isPlatformAdministrator\) return <PlatformAdminScreen/);
  assert.ok(screen.includes('"/platform/schools"') || screen.includes('"/platform/users"'));
  assert.match(screen, /School directory/);
  assert.match(screen, /User directory/);
  assert.match(screen, /URLSearchParams/);
  assert.match(screen, /pagination/);
  assert.match(screen, /\/platform\/schools\//);
  assert.match(screen, /\/subscription/);
  assert.match(screen, /School details/);
  assert.match(screen, /Start 30-day free trial/);
  assert.match(screen, /Activate school/);
  assert.match(screen, /Suspend school/);
  assert.match(screen, /Reactivate school/);
  assert.match(screen, /suspensionReason/);
  assert.match(screen, /System audit/);
  assert.match(screen, /Commercial audit/);
  assert.match(screen, /User details/);
  assert.match(screen, /EDIT PROFILE/);
  assert.match(screen, /ROLE MANAGEMENT/);
  assert.match(screen, /ACCOUNT ACCESS/);
  assert.match(screen, /\/platform\/users\//);
  assert.match(screen, /Save profile/);
  assert.match(screen, /Save role/);
  assert.match(screen, /Activate user/);
  assert.match(screen, /Suspend user/);
  assert.match(screen, /Reactivate user/);
  assert.match(screen, /Create school user/);
  assert.match(screen, /Create user/);
  assert.match(screen, /\/platform\/users/);
  assert.match(screen, /ROLE FILTER/);
  assert.match(screen, /STATUS FILTER/);
  assert.match(screen, /SCHOOL FILTER/);
  assert.match(screen, /tenantId/);
  assert.match(screen, /userRoleFilter/);
  assert.match(screen, /userStatusFilter/);
  assert.match(screen, /accountant.*librarian.*transport_manager/);
  assert.match(screen, /unsupported in this release/);
  assert.match(screen, /You cannot change your own role/);
  assert.match(screen, /String\(userDetails.id\) === String\(user\?\.id \|\| user\?\._id\)/);
  assert.match(screen, /createUserMessage \? <Text/);
  for (const section of ["plans", "billing", "audit"]) {
  assert.ok(
    screen.includes(`"${section}"`),
    "platform admin mobile should expose " + section
  );
}
});


test('school administrator mobile overview exposes the same core school operations as its navigation', async () => {
  const app = await readFile(new URL('../src/app/(app)/index.js', import.meta.url), 'utf8');
  assert.match(app, /\["school_admin", "principal"\]\.includes\(user\?\.role\)/);
  assert.match(app, /NET FEE COLLECTION/);
  assert.match(app, /adminPulseFinance/);
  assert.match(app, /label:"Fees & payments".*label:"Enrollments".*label:"Examinations".*label:"Communications"/s);
  assert.match(app, /Active students/);
  assert.match(app, /Attendance trend/);
  assert.match(app, /Academic performance/);
});


test('Principal mobile dashboard exposes decision support, class and subject comparisons, watchlist and explainable projections', async () => {
  const app = await readFile(new URL('../src/app/(app)/index.js', import.meta.url), 'utf8');
  assert.match(app, /const isPrincipal = user\?\.role === "principal"/);
  for (const label of ['Priority review queue', 'Explainable projections', 'Class performance', 'Subject performance', 'Attendance support watchlist']) {
    assert.ok(app.includes(label), 'Principal mobile dashboard should include ' + label);
  }
  assert.ok(app.includes('Data Coverage & Readiness'), 'Principal mobile dashboard should expose data coverage and readiness');
  assert.ok(app.includes('dataCoverage'), 'Principal mobile dashboard should consume data coverage');
  for (const field of ['leadershipInsights', 'classPerformance', 'subjectPerformance', 'attendanceRisk', 'forecasts', 'projectedMonthEndNet', 'projectedMonthEndEnrollments']) {
    assert.ok(app.includes(field), 'Principal mobile dashboard should consume ' + field);
  }
  assert.match(app, /item\.destination === "Fees & Payments" \? "fees" : item\.destination === "Examinations" \? "examinations" : "attendance"/);
  assert.match(app, /isPrincipal \? "Institutional overview" : "School snapshot"/);
});

test('School Admin mobile Modules lists student documents only once', async () => {
  const app = await readFile(new URL('../src/app/(app)/index.js', import.meta.url), 'utf8');
  const documentShortcuts = app.match(/<Text style=\{styles\.secondaryButtonText\}>Student documents<\/Text>/g) || [];
  assert.equal(documentShortcuts.length, 1);
  assert.match(app, /People & records[\s\S]*Student documents[\s\S]*Enrollments & class placements/);
});

test('teacher mobile retry actions reload the currently selected teaching workflow', async () => {
  const workspace = await readFile(new URL('../src/components/TeacherWorkspaceScreen.js', import.meta.url), 'utf8');
  const announcements = await readFile(new URL('../src/components/TeacherAnnouncementsScreen.js', import.meta.url), 'utf8');
  const timetable = await readFile(new URL('../src/components/TimetableScreen.js', import.meta.url), 'utf8');
  assert.match(workspace, /if\(tab==="homework"\)return activeHomework\?loadSubmissions\(activeHomework\):loadBase\(\)/);
  assert.match(workspace, /if\(tab==="exams"\)return selectedExam\?loadExamRoster\(selectedExam\):loadBase\(\)/);
  assert.match(workspace, /if\(tab==="reports"\)return runReport\(\)/);
  assert.match(workspace, /onPress=\{retryCurrentTab\}/);
  assert.match(announcements, /onPress=\{load\}/);
  assert.match(timetable, /const params = isTeacher \? \{\}/);
  assert.match(timetable, /getTimetable\(params\)/);
});

test('teacher mobile attendance reports support an explicit date range', async () => {
  const workspace = await readFile(new URL('../src/components/TeacherWorkspaceScreen.js', import.meta.url), 'utf8');
  assert.match(workspace, /const \[reportFrom,setReportFrom\]=useState\(""\)/);
  assert.match(workspace, /const \[reportTo,setReportTo\]=useState\(""\)/);
  assert.match(workspace, /const from=reportFrom\|\|/);
  assert.match(workspace, /const to=reportTo\|\|/);
  assert.match(workspace, /from>to/);
  assert.match(workspace, /From date \(YYYY-MM-DD\)/);
  assert.match(workspace, /To date \(YYYY-MM-DD\)/);
});

test('student section refresh reports partial failures deterministically', async () => {
  const workspace = await readFile(new URL('../src/components/StudentWorkspaceScreen.js', import.meta.url), 'utf8');
  assert.match(workspace, /const updates = \{\}/);
  assert.match(workspace, /else failed\.push\(name\)/);
  assert.match(workspace, /if \(Object\.keys\(updates\)\.length\) setData/);
  assert.match(workspace, /setPartialErrors\(\(previous\) => .*failed/);
  assert.match(workspace, /Previously loaded information has been kept/);
});

test('teacher mobile workspace preserves separate subject assignments within the same class', async () => {
  const workspace = await readFile(new URL('../src/components/TeacherWorkspaceScreen.js', import.meta.url), 'utf8');
  assert.match(workspace, /id\(a\.subjectId\)\|\|"all"/);
  assert.match(workspace, /\[\["overview","Dashboard"\],\["attendance","Attendance"\],\["students","My students"\],\["homework","Homework"\],\["exams","Exams"\]/);
  assert.match(workspace, /\["announcements","Announcements"\],\["messages","Private messages"\]/);
  assert.match(workspace, /\/teacher-assignments\?status=active/);
});

test('mobile workspace routing preserves the six supported account boundaries', async () => {
  const app = await readFile(new URL('../src/app/(app)/index.js', import.meta.url), 'utf8');
  assert.match(app, /user\?\.role === "platform_admin"/);
  assert.match(app, /if \(isPlatformAdministrator\) return <PlatformAdminScreen/);
  assert.match(app, /user\?\.role === "teacher"/);
  assert.match(app, /user\?\.role === "student" \|\| user\?\.role === "parent"/);
  assert.match(app, /\["school_admin", "principal"\]\.includes\(user\?\.role\)/);
  assert.match(app, /user\?\.role === "parent" \? <ParentCommunicationScreen/);
  assert.match(app, /isStudentAccount \? <StudentWorkspaceScreen/);
  assert.match(app, /\["home", "more"\]/);
  assert.match(app, /\["notices","Notices"\],\["notifications","Notifications"\],\["messages","Messages"\]/);
  assert.match(app, /if \(!hasMobileWorkspace\)/);
});

test('mobile school administrator and principal share permitted operations without school user administration', async () => {
  const app = await readFile(new URL('../src/app/(app)/index.js', import.meta.url), 'utf8');
  assert.match(app, /const isSchoolAdministrator = \["school_admin", "principal"\]/);
  assert.match(app, /isSchoolAdministrator \? tabs :/);
  assert.match(app, /isSchoolAdministrator \? <>/);
  assert.doesNotMatch(app, /SchoolUserDirectory|User Management/);
});

test('school administrators have a dedicated private and group communications workspace', async () => {
  const app = await readFile(new URL('../src/app/(app)/index.js', import.meta.url), 'utf8');
  const screen = await readFile(new URL('../src/components/StaffCommunicationsScreen.js', import.meta.url), 'utf8');
  assert.match(app, /key: "communications", label: "Communications"/);
  assert.match(app, /activeTab === "communications"/);
  assert.match(screen, /TeacherMessagingScreen/);
  assert.match(screen, /TeacherGroupMessagingScreen/);
  assert.match(screen, /Private messages/);
  assert.match(screen, /Groups & invitations/);
});

test('mobile parent communication remains distinct from the student academic workspace', async () => {
  const app = await readFile(new URL('../src/app/(app)/index.js', import.meta.url), 'utf8');
  assert.match(app, /user\?\.role === "parent" \? <ParentCommunicationScreen/);
  assert.match(app, /isStudentAccount \? <StudentWorkspaceScreen/);
  assert.match(app, /apiRequest\("\/portal\/announcements"\)/);
  assert.match(app, /apiRequest\("\/portal\/notifications"\)/);
});

test('teacher mobile group messaging uses unified invitations, group and membership APIs', async () => {
 const groups=await readFile(new URL('../src/components/TeacherGroupMessagingScreen.js',import.meta.url),'utf8');
 const workspace=await readFile(new URL('../src/components/TeacherWorkspaceScreen.js',import.meta.url),'utf8');
 for(const endpoint of ['/messaging/unified/conversations','/messaging/unified/invitations','/messaging/unified/contacts','/messaging/unified/groups','/messaging/unified/groups/']) assert.ok(groups.includes(endpoint));
 assert.ok(groups.includes("contextType: selectedAudience.contextType"));
 assert.ok(groups.includes("contextId: selectedAudience.contextId"));
 assert.ok(groups.includes("memberIds: []"));
 assert.ok(groups.includes("deliveryMode"));
 assert.ok(groups.includes("targetUserId: id(contact.userId)"));
 assert.ok(groups.includes("body: { accept }"));
 assert.ok(groups.includes('body: { action: "leave" }'));
 assert.ok(groups.includes("makeAudiences"));
 assert.ok(!groups.includes("/teacher-assignments?status=active"));
 assert.ok(!groups.includes("/enrollments?"));
 assert.match(workspace,/TeacherGroupMessagingScreen/);assert.match(workspace,/\["groups","Groups"\]/);assert.match(workspace,/tab==="groups"/);
});


test('school mobile sessions load tenant branding and apply it to teacher and student workspaces', async () => {
  const auth = await readFile(new URL('../src/auth/AuthProvider.js', import.meta.url), 'utf8');
  const theme = await readFile(new URL('../src/theme/ThemeProvider.js', import.meta.url), 'utf8');
  const layout = await readFile(new URL('../src/app/_layout.js', import.meta.url), 'utf8');
  const teacher = await readFile(new URL('../src/components/TeacherWorkspaceScreen.js', import.meta.url), 'utf8');
  const student = await readFile(new URL('../src/components/StudentWorkspaceScreen.js', import.meta.url), 'utf8');
  assert.match(auth, /apiRequest\("\/school\/context"\)/);
  assert.match(auth, /schoolContext/);
  assert.match(theme, /branding\.primaryColor/);
  assert.match(theme, /platform_admin/);
  assert.match(layout, /<AuthProvider><ThemeProvider>/);
  assert.match(teacher, /schoolContext\?\.school\?\.name/);
  assert.match(teacher, /rosterCard/);
  assert.match(student, /schoolContext\?\.school\?\.name/);
});


test('mobile school entry resolves a public school identity before branded sign-in', async () => {
  const entry = await readFile(new URL('../src/app/(auth)/school.js', import.meta.url), 'utf8');
  const root = await readFile(new URL('../src/app/index.js', import.meta.url), 'utf8');
  const login = await readFile(new URL('../src/app/(auth)/login.js', import.meta.url), 'utf8');
  const auth = await readFile(new URL('../src/auth/AuthProvider.js', import.meta.url), 'utf8');
  assert.match(entry, /selectSchool\(normalized\)/);
  assert.match(entry, /Find your school/);
  assert.ok(root.includes("/(auth)/school"));
  assert.match(auth, /\/school\/identity\//);
  assert.match(login, /schoolPreview\?\.branding\?\.logoUrl/);
  assert.match(login, /schoolPreview\?\.name/);
  assert.match(login, /tenantSlug/);
  assert.doesNotMatch(login, /accountType ===/);
});

test('mobile authenticated shell derives workspace and navigation styles from tenant theme', async () => {
  const app = await readFile(new URL('../src/app/(app)/index.js', import.meta.url), 'utf8');
  const theme = await readFile(new URL('../src/theme/ThemeProvider.js', import.meta.url), 'utf8');
  assert.match(app, /const \{ colors: themeColors \} = useTheme\(\)/);
  assert.match(app, /createStyles\(themeColors\)/);
  assert.match(app, /schoolContext\?\.school\?\.branding\?\.logoUrl/);
  assert.match(theme, /schoolPreview/);
  assert.match(app, /navIndicator/);
});


test('mobile workspace bottom navigation consumes the device safe-area inset instead of shrinking the whole shell', async () => {
  const app = await readFile(new URL('../src/app/(app)/index.js', import.meta.url), 'utf8');
  const student = await readFile(new URL('../src/components/StudentWorkspaceScreen.js', import.meta.url), 'utf8');
  assert.match(app, /useSafeAreaInsets/);
  assert.match(app, /return <AppScreen style={styles\.screen} edges={\["top"\]}>/);
  assert.match(app, /paddingBottom: Math\.max\(insets\.bottom, 8\)/);
  assert.match(student, /useSafeAreaInsets/);
  assert.match(student, /paddingBottom: Math\.max\(insets\.bottom, 7\)/);
});

test('student More keeps sign-out available while portal data is loading or unavailable', async () => {
  const student = await readFile(new URL('../src/components/StudentWorkspaceScreen.js', import.meta.url), 'utf8');
  assert.match(student, /section === "more" \? <View style={styles\.morePage}>/);
  assert.match(student, /!loading && !error \? <Panel styles={styles} title="Your school resources"/);
  assert.match(student, /<TouchableOpacity style={styles\.signOutButton} onPress={onSignOut}>/);
});

test('switching school identity clears stale branding and ignores superseded identity requests', async () => {
  const auth = await readFile(new URL('../src/auth/AuthProvider.js', import.meta.url), 'utf8');
  assert.match(auth, /schoolSelectionRequest = useRef\(0\)/);
  assert.match(auth, /const requestId = \+\+schoolSelectionRequest\.current/);
  assert.match(auth, /setSchoolPreview\(null\);\s*setSchoolContext\(null\);/);
  assert.match(auth, /requestId !== schoolSelectionRequest\.current/);
  assert.match(auth, /setSchoolPreview\(identity\)/);
});


test('student workspace keeps primary destinations visible and the bottom bar outside the scroll view', async () => {
  const workspace = await readFile(new URL('../src/components/StudentWorkspaceScreen.js', import.meta.url), 'utf8');
  const scrollEnd = workspace.indexOf('</ScrollView>');
  const bottomNav = workspace.indexOf('styles.studentBottomNav', scrollEnd);
  assert.ok(scrollEnd >= 0 && bottomNav > scrollEnd, 'student bottom navigation must be a sibling after the scroll view');
  assert.match(workspace, /\[\["overview","Home","⌂"\],\["learning","Learning","▤"\],\["timetable","Timetable","▦"\],\["attendance","Attendance","✓"\],\["more","More","•••"\]\]/);
  for (const destination of ['My profile', 'Fees & payments', 'Examination results', 'Documents', 'Notices & notifications', 'Class messages']) {
    assert.ok(workspace.includes(destination), 'More resources should expose ' + destination);
  }
  assert.match(workspace, /paddingBottom: Math\.max\(insets\.bottom, 7\)/);
});


test('student mobile dashboard presents a compact profile identity, prioritized school metrics and focused overview cards', async () => {
  const workspace = await readFile(new URL('../src/components/StudentWorkspaceScreen.js', import.meta.url), 'utf8');
  assert.match(workspace, /dashboardIntro/);
  assert.match(workspace, /dashboardProfileStrip/);
  assert.match(workspace, /ATTENDANCE/);
  assert.match(workspace, /TO COMPLETE/);
  assert.match(workspace, /FEE BALANCE/);
  assert.match(workspace, /Homework to complete/);
  assert.match(workspace, /Recent examination results/);
  assert.match(workspace, /Latest school notices/);
  assert.match(workspace, /dashboardProfileAction/);
});


test('teacher mobile workspace opens on a dashboard with assigned-class context and task shortcuts', async () => {
  const workspace = await readFile(new URL('../src/components/TeacherWorkspaceScreen.js', import.meta.url), 'utf8');
  assert.match(workspace, /useState\("overview"\)/);
  assert.match(workspace, /\["overview","Dashboard"\]/);
  assert.match(workspace, /Your teaching at a glance/);
  assert.match(workspace, /My assigned classes/);
  assert.match(workspace, /Mark attendance/);
  assert.match(workspace, /Manage homework/);
  assert.match(workspace, /Enter exam marks/);
  assert.match(workspace, /Attendance reports/);
});


test('school admin mobile navigation is organized around administrative workspaces and retains existing module entry points', async () => {
  const app = await readFile(new URL('../src/app/(app)/index.js', import.meta.url), 'utf8');
  assert.ok(app.includes('const visibleTabs = isPrincipal ? ['));
  assert.ok(app.includes('user?.role === "school_admin" ? ['));
  for (const label of ['label: "Home"', 'label: "People"', 'label: "Operations"', 'label: "Finance"', 'label: "Modules"']) assert.ok(app.includes(label), 'School Admin navigation should include ' + label);
  for (const destination of ['Student directory', 'Teachers & staff', 'Student documents', 'Attendance register', 'Timetable', 'Staff communications', 'Examinations & results', 'Reports & analytics', 'Enrollments & class placements', 'Fees & Payments']) assert.ok(app.includes(destination), 'School Admin module hub should expose ' + destination);
  assert.match(app, /Academic years, terms, classes, sections, subjects and teacher assignments/);
});


test('school admin mobile dashboard exposes finance, enrolment, academic and communication shortcuts', async () => {
  const app = await readFile(new URL('../src/app/(app)/index.js', import.meta.url), 'utf8');
  for (const destination of ['label:"Fees & payments"', 'label:"Enrollments"', 'label:"Examinations"', 'label:"Communications"', 'Guardian records and user account administration', 'School announcements and messaging oversight']) {
    assert.ok(app.includes(destination), 'School Admin dashboard should expose ' + destination);
  }
});


test('principal mobile dashboard mirrors web institutional trend and risk insights', async () => {
  const app = await readFile(new URL('../src/app/(app)/index.js', import.meta.url), 'utf8');
  for (const section of ['Academic progress', 'Fee collection trend', 'Invoice collection rate', 'Attendance early warning', 'Enrollment momentum']) {
    assert.ok(app.includes(section), 'Principal mobile analytics should include ' + section);
  }
  for (const source of ['performanceTrend', 'feeTrend', 'attendanceRisk', 'enrollmentTrend', 'riskMethodology']) {
    assert.ok(app.includes(source), 'Principal mobile analytics should use ' + source);
  }
  assert.match(app, /Net posted payments account for recorded reversals/);
  assert.match(app, /report\.analytics\?\.riskMethodology \|\|/);
  assert.match(app, /not a prediction of future absence/);
});

test('principal mobile workspace prioritizes leadership destinations and keeps operational modules in More', async () => {
  const app = await readFile(new URL('../src/app/(app)/index.js', import.meta.url), 'utf8');
  const principalTabs = app.slice(app.indexOf('const visibleTabs = isPrincipal'), app.indexOf(': user?.role === "school_admin"'));
  for (const label of ['label: "Home"', 'label: "Students"', 'label: "Attendance"', 'label: "Exams"', 'label: "More"']) {
    assert.ok(principalTabs.includes(label), 'Principal navigation should include ' + label);
  }
  assert.doesNotMatch(principalTabs, /Timetable|Staff|Communications/);
  for (const destination of ['Leadership & review', 'Examinations & academic outcomes', 'Reports & analytics', 'Attendance review', 'School oversight', 'Fees & payments', 'Teachers & staff', 'Staff communications']) {
    assert.ok(app.includes(destination), 'Principal More workspace should expose ' + destination);
  }
  assert.match(app, /accessibilityRole="tab" accessibilityLabel=\{tab\.label\} accessibilityState=\{\{ selected: activeTab === tab\.key \}\}/);
  assert.match(app, /LEADERSHIP BRIEFING/);
});


test('principal and school admin dashboard metric components receive theme styles explicitly', async () => {
  const app = await readFile(new URL('../src/app/(app)/index.js', import.meta.url), 'utf8');
  assert.match(app, /function PerformanceMetric\(\{ styles, value, label \}\)/);
  assert.match(app, /<PerformanceMetric styles=\{styles\}/);
  assert.match(app, /function LegendRow\(\{ styles, color, label, value \}\)/);
  assert.match(app, /function LegendRow\(\{ styles, color, label, value \}\) \{ return <View style=\{styles\.legendRow\}/);
  assert.match(app, /function PerformanceMetric\(\{ styles, value, label \}\) \{ return <View style=\{styles\.performanceMetric\}/);
});

test('mobile reports pass their theme styles into every metric card', async () => {
  const reports = await readFile(new URL('../src/components/ReportsScreen.js', import.meta.url), 'utf8');
  assert.match(reports, /function Metric\(\{label,value,note,s\}\)/);
  assert.match(reports, /<Metric key=\{item\.label\} s=\{s\} label=\{item\.label\} value=\{item\.value\} note=\{item\.note\}\/>/);
  assert.match(reports, /<Metric s=\{s\} label="Class average"/);
  assert.match(reports, /<Metric s=\{s\} label="Attendance rate"/);
});


test('mobile student detail passes theme styles to every InfoRow to prevent detail-screen render errors', async () => {
  const students = await readFile(new URL('../src/components/StudentsScreen.js', import.meta.url), 'utf8');
  assert.match(students, /function InfoRow\(\{ label, value, styles \}\)/);
  assert.doesNotMatch(students, /<InfoRow (?!styles=\{styles\})label=/);
  assert.match(students, /<InfoRow styles=\{styles\} label="Gender"/);
  assert.match(students, /<InfoRow styles=\{styles\} label="Guardian"/);
  assert.match(students, /<InfoRow styles=\{styles\} key=\{label\}/);
});
