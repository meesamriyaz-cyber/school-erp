
import { useCallback, useEffect, useState } from "react";
import { UiIcon } from "./components/UiIcon.jsx";
import { apiRequest } from "./lib/api.js";
import "./theme/tokens.css";
import "./App.css";
import "./components/ui/ui.css";
import "./components/Phase7Management.css";
import "./workspace-foundation.css";
import "./school-branding.css";
import "./components/SchoolAdminOperationalRedesign.css";
import "./components/SchoolAdminAcademicRedesign.css";
import { AuthProvider } from "./context/AuthContext.jsx";
import { ThemeProvider } from "./theme/ThemeProvider.jsx";
import { useAuth } from "./context/authContext.js";
import LoginPage from "./components/LoginPage.jsx";
import StudentDirectory from "./components/StudentDirectory.jsx";
import AcademicYearManagement from "./components/AcademicYearManagement.jsx";
import AcademicTermsManagement from "./components/AcademicTermsManagement.jsx";
import ClassCurriculumManagement from "./components/ClassCurriculumManagement.jsx";
import ClassesManagement from "./components/ClassesManagement.jsx";
import SectionsManagement from "./components/SectionsManagement.jsx";
import EnrollmentsManagement from "./components/EnrollmentsManagement.jsx";
import PlatformAdminWorkspace from "./components/PlatformAdminWorkspace.jsx";
import SchoolUserDirectory from "./components/SchoolUserDirectory.jsx";
import GuardianDirectory from "./components/GuardianDirectory.jsx";
import AttendanceManagement from "./components/AttendanceManagement.jsx";
import AttendanceReports from "./components/AttendanceReports.jsx";
import SubjectManagement from "./components/SubjectManagement.jsx";
import TeacherAssignments from "./components/TeacherAssignments.jsx";
import TimetableManagement from "./components/TimetableManagement.jsx";
import ExaminationManagement from "./components/ExaminationManagement.jsx";
import ExaminationResultApprovals from "./components/ExaminationResultApprovals.jsx";
import GradingScaleManagement from "./components/GradingScaleManagement.jsx";
import StudentResultsPortal from "./components/StudentResultsPortal.jsx";
import HomeworkManagement from "./components/HomeworkManagement.jsx";
import FeeManagement from "./components/FeeManagement.jsx";
import StaffManagement from "./components/StaffManagement.jsx";
import TeacherTimetablePortal from "./components/TeacherTimetablePortal.jsx";
import AnnouncementManagement from "./components/AnnouncementManagement.jsx";
import MessagingWorkspace from "./components/MessagingWorkspace.jsx";
import CertificatesReports from "./components/CertificatesReports.jsx";
import StudentDocumentManagement from "./components/StudentDocumentManagement.jsx";
import SchoolDashboard from "./components/SchoolDashboard.jsx";
import { clearSavedSchoolSlug, getAuthenticatedWorkspacePath, getSavedSchoolSlug, getSchoolSlugFromPath, getWorkspaceRoute, normalizeSchoolSlug, saveSchoolSlug } from "./lib/workspaceRouting.js";
const schoolAdminNavigation = [
  { label: "Overview", icon: "dashboard", group: "Overview" },
  { label: "Students", icon: "users", group: "People & records" },
  { label: "Student Documents", icon: "file", group: "People & records" },
  { label: "Guardians", icon: "user", group: "People & records" },
  { label: "Teachers & Staff", icon: "graduation", group: "People & records" },
  { label: "User Management", icon: "shield", group: "People & records" },
  { label: "Academic Years", icon: "calendar", group: "Academic setup" },
  { label: "Academic Terms", icon: "calendar-range", group: "Academic setup" },
  { label: "Classes", icon: "school", group: "Academic setup" },
  { label: "Sections", icon: "layers", group: "Academic setup" },
  { label: "Subjects", icon: "book", group: "Academic setup" },
  { label: "Class Curriculum", icon: "book", group: "Academic setup" },
  { label: "Teacher Assignments", icon: "user-cog", group: "Academic setup" },
  { label: "Enrollments", icon: "clipboard-list", group: "Academic setup" },
  { label: "Grading Scales", icon: "layers", group: "Academic setup" },
  { label: "Attendance", icon: "check", group: "Daily operations" },
  { label: "Attendance Reports", icon: "clipboard-check", group: "Daily operations" },
  { label: "Timetable", icon: "calendar", group: "Daily operations" },
  { label: "Examinations", icon: "file", group: "Daily operations" },
  { label: "Result Approvals", icon: "shield-check", group: "Daily operations" },
  { label: "Homework & Classwork", icon: "clipboard-check", group: "Daily operations" },
  { label: "Certificates & Reports", icon: "award", group: "Daily operations" },
  { label: "Fees & Payments", icon: "wallet", group: "Finance" },
  { label: "Private Messages", icon: "message-circle", group: "Communication" },
  { label: "Groups", icon: "users", group: "Communication" },
  { label: "Announcements", icon: "megaphone", group: "Communication" },
];
const principalNavigation = [
  { label: "Overview", icon: "dashboard", group: "Overview" },
  { label: "Students", icon: "users", group: "People & oversight" },
  { label: "Teachers & Staff", icon: "graduation", group: "People & oversight" },
  { label: "Classes", icon: "school", group: "Academic oversight" },
  { label: "Sections", icon: "layers", group: "Academic oversight" },
  { label: "Subjects", icon: "book", group: "Academic oversight" },
  { label: "Class Curriculum", icon: "book", group: "Academic oversight" },
  { label: "Teacher Assignments", icon: "user-cog", group: "Academic oversight" },
  { label: "Enrollments", icon: "clipboard-list", group: "Academic oversight" },
  { label: "Attendance Reports", icon: "clipboard-check", group: "Performance & approvals" },
  { label: "Timetable", icon: "calendar", group: "Performance & approvals" },
  { label: "Examinations", icon: "file", group: "Performance & approvals" },
  { label: "Result Approvals", icon: "shield-check", group: "Performance & approvals" },
  { label: "Certificates & Reports", icon: "award", group: "Performance & approvals" },
  { label: "Homework & Classwork", icon: "clipboard-check", group: "Performance & approvals" },
  { label: "Private Messages", icon: "message-circle", group: "Communication" },
  { label: "Groups", icon: "users", group: "Communication" },
  { label: "Announcements", icon: "megaphone", group: "Communication" },
  { label: "Messaging Oversight", icon: "shield", group: "Communication" },
];
const schoolAdminNavigationGroups = ["People & records", "Academic setup", "Daily operations", "Finance", "Communication"];
const principalNavigationGroups = ["People & oversight", "Academic oversight", "Performance & approvals", "Communication"];


function SchoolEntryPage() {
  const [schoolSlug, setSchoolSlug] = useState("");
  const [error, setError] = useState("");

  function handleSubmit(event) {
    event.preventDefault();
    const slug = normalizeSchoolSlug(schoolSlug);
    if (!slug) {
      setError("Enter a valid school URL slug.");
      return;
    }
    saveSchoolSlug(slug);
    window.location.assign(`/${slug}`);
  }

  return (
    <main className="auth-page">
      <section className="auth-card auth-card--school" aria-label="School portal entry">
        <aside className="auth-visual">
          <div className="auth-visual-photo" aria-hidden="true" />
          <div className="auth-visual-shade" aria-hidden="true" />
          <div className="auth-visual-top">
            <span className="auth-visual-symbol">S</span>
            <span className="auth-visual-brand">SCHOOLSUITE</span>
          </div>
          <div className="auth-visual-copy">
            <span className="auth-visual-kicker">LEARNING • GROWTH • POSSIBILITY</span>
            <h2>Every student deserves room to shine.</h2>
            <p>One welcoming place for your school community to learn, connect and thrive.</p>
          </div>
          <div className="auth-visual-footer"><span className="auth-visual-caption">POWERED BY CUTTINGEDGE ENTERPRISES</span></div>
        </aside>
        <div className="auth-panel">
          <div className="auth-panel-heading">
            <div className="auth-brand-lockup">
              <span className="auth-brand-mark">S</span>
              <span className="auth-brand-name">School<span>Suite</span></span>
            </div>
            <span className="auth-eyebrow">SCHOOL MANAGEMENT PLATFORM</span>
          </div>
          <div className="auth-form-heading">
            <h1>Find your school</h1>
            <p>Enter the school URL provided by your school administrator.</p>
          </div>
          <form className="auth-form" onSubmit={handleSubmit}>
            <label htmlFor="schoolSlug">School URL</label>
            <input id="schoolSlug" name="schoolSlug" value={schoolSlug} onChange={(event) => { setSchoolSlug(event.target.value); setError(""); }} placeholder="e.g. green-valley" autoComplete="off" maxLength={80} required />
            <small className="auth-field-hint">Example: localhost:5173/green-valley</small>
            {error && <div className="auth-error" role="alert">{error}</div>}
            <button className="auth-submit" type="submit">Continue to school</button>
          </form>
          <p className="auth-security-note">Your school's account and data are protected by tenant-specific access controls.</p>
          <div className="auth-panel-footer"><span>CUTTINGEDGE ENTERPRISES</span><span>SECURE SCHOOL ACCESS</span></div>
        </div>
      </section>
    </main>
  );
}

function DashboardApp() {
   const { status, user, schoolContext, logout, accessToken } = useAuth();
   const [pathname, setPathname] = useState(() => window.location.pathname);
   const [activeAcademicYear, setActiveAcademicYear] = useState(null);
   const [activePage, setActivePage] = useState("Overview");
   const [sidebarOpen, setSidebarOpen] = useState(false);
   const [navigationQuery, setNavigationQuery] = useState("");
   const [collapsedGroups, setCollapsedGroups] = useState({});
   const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
   const workspaceRoute = getWorkspaceRoute(pathname);
   const handleInvalidSchool = useCallback(() => {
     clearSavedSchoolSlug(getSchoolSlugFromPath(pathname));
     window.history.replaceState({}, "", "/");
     setPathname("/");
   }, [pathname]);

   useEffect(() => {
     const handlePopState = () => setPathname(window.location.pathname);
     window.addEventListener("popstate", handlePopState);
     return () => window.removeEventListener("popstate", handlePopState);
   }, []);

   useEffect(() => {
     if (status === "loading") return;

     if (status !== "authenticated" && workspaceRoute === "entry") {
       const savedSlug = getSavedSchoolSlug();
       if (savedSlug) {
         const savedPath = "/" + savedSlug;
         window.history.replaceState({}, "", savedPath);
         window.dispatchEvent(new PopStateEvent("popstate"));
       }
       return;
     }

     const targetPath = status === "authenticated"
       ? getAuthenticatedWorkspacePath(user?.role, schoolContext?.school?.slug)
       : workspaceRoute === "not-found" ? "/" : null;
     if (targetPath && pathname !== targetPath) {
       window.history.replaceState({}, "", targetPath);
       window.dispatchEvent(new PopStateEvent("popstate"));
     }
   }, [pathname, status, user?.role, schoolContext?.school?.slug, workspaceRoute]);

    useEffect(() => {
        if (
      status !== "authenticated" ||
      !accessToken ||
      !["school_admin", "principal"].includes(user?.role)
    ) {
      return undefined;
    }

     const controller = new AbortController();
     apiRequest("/academic-years?status=active", {
       accessToken,
       signal: controller.signal,
     }).then((response) => {
       if (!controller.signal.aborted) {
         setActiveAcademicYear(Array.isArray(response?.data) ? response.data[0] || null : null);
       }
     }).catch((error) => {
       if (error.name !== "AbortError" && !controller.signal.aborted) {
         setActiveAcademicYear(null);
       }
     });

     return () => controller.abort();
   }, [accessToken, status, user?.role]);
     if (status === "loading") {
    return (
      <main className="auth-loading">
        <div className="auth-brand-mark">S</div>
        <p>Restoring your session…</p>
      </main>
    );
  }

  if (status !== "authenticated") {
    if (workspaceRoute === "entry") return <SchoolEntryPage />;
    if (workspaceRoute === "platform") return <LoginPage key="platform" workspaceMode="platform" />;
    if (workspaceRoute === "school") {
      return (
        <LoginPage
          key={pathname}
          workspaceMode="school"
          tenantSlug={getSchoolSlugFromPath(pathname)}
          onInvalidSchool={handleInvalidSchool}
        />
      );
    }
    return <SchoolEntryPage />;
  }

  const permittedPath = getAuthenticatedWorkspacePath(user?.role, schoolContext?.school?.slug);
  if (pathname !== permittedPath) {
    return (
      <main className="auth-loading" role="status">
        <div className="auth-brand-mark">S</div>
        <p>Opening your workspace…</p>
      </main>
    );
  }

  const schoolBranding = schoolContext?.school?.branding || {};
  const schoolBrandStyle = {
    ...(schoolBranding.primaryColor ? { "--se-primary": schoolBranding.primaryColor, "--ss-primary": schoolBranding.primaryColor, "--ss-primary-strong": schoolBranding.primaryColor } : {}),
    ...(schoolBranding.secondaryColor ? { "--se-secondary": schoolBranding.secondaryColor } : {}),
    ...(schoolBranding.accentColor ? { "--se-accent": schoolBranding.accentColor, "--ss-primary-soft": schoolBranding.accentColor } : {}),
    ...(schoolBranding.backgroundColor ? { "--se-background": schoolBranding.backgroundColor, "--ss-page": schoolBranding.backgroundColor } : {}),
    ...(schoolBranding.surfaceColor ? { "--se-surface": schoolBranding.surfaceColor, "--ss-surface": schoolBranding.surfaceColor } : {}),
    ...(schoolBranding.textColor ? { "--se-ink": schoolBranding.textColor, "--se-text": schoolBranding.textColor, "--ss-ink": schoolBranding.textColor, "--ss-ink-soft": schoolBranding.textColor } : {}),
  };

  if (user?.role === "student" || user?.role === "parent") {
    return <div className="school-branding-scope" style={schoolBrandStyle}><StudentResultsPortal /></div>;
  }

  if (user?.role === "teacher") {
    return <div className="school-branding-scope" style={schoolBrandStyle}><TeacherTimetablePortal /></div>;
  }

  if (user?.role === "platform_admin") {
    return <PlatformAdminWorkspace />;
  }
  if (!["school_admin", "principal"].includes(user?.role)) {
  return (
    <main className="auth-loading">
      <div className="auth-brand-mark">S</div>
      <h1>Workspace unavailable</h1>
      <p>
        {user?.role === "accountant"
          ? "The advanced Accounts workspace is a separately enabled module and is not currently available for this school account. Core fee collection remains part of the school workspace."
          : user?.role === "transport_manager"
            ? "The Transport workspace is a separately enabled module and is not currently available for this school account."
            : user?.role === "librarian"
              ? "A dedicated librarian workspace is not currently available for this account."
              : "Your account does not currently have access to the school administration workspace."}
      </p>
      <button
        className="logout-button"
        type="button"
        onClick={() => {
          void logout();
        }}
      >
        Sign out
      </button>
    </main>
  );
}

  const schoolName = schoolContext?.school?.name || "School workspace";
  const schoolBrandInitial = schoolName.trim().slice(0, 1).toUpperCase() || "S";
  const fullName = [user?.firstName, user?.lastName]
    .filter(Boolean)
    .join(" ") || "School Administrator";

  const initials = fullName
    .split(/\s+/)
    .map((part) => part[0])
    .join("")
    .slice(0, 2)
    .toUpperCase();

  const selectPage = (page) => {
    setActivePage(page);
    setSidebarOpen(false);
    setNavigationQuery("");
    const group = (user?.role === "principal" ? principalNavigation : schoolAdminNavigation).find((item) => item.label === page)?.group;
    if (group && group !== "Overview") setCollapsedGroups((current) => ({ ...current, [group]: false }));
  };
  const isPrincipal = user?.role === "principal";
  const availableNavigation = isPrincipal ? principalNavigation : schoolAdminNavigation;
  const navigationGroups = isPrincipal ? principalNavigationGroups : schoolAdminNavigationGroups;
  const filteredNavigation = availableNavigation.filter((item) => item.label.toLowerCase().includes(navigationQuery.trim().toLowerCase()) || item.group.toLowerCase().includes(navigationQuery.trim().toLowerCase()));
  const toggleNavigationGroup = (group) => setCollapsedGroups((current) => ({ ...current, [group]: !current[group] }));

  return (
    <div className={`erp-shell erp-shell-${user?.role === "principal" ? "principal" : "school-admin"} erp-shell-school-admin-redesign ${sidebarCollapsed ? "erp-shell-nav-collapsed" : ""}`} style={schoolBrandStyle}>
      {sidebarOpen && (
        <button
          className="sidebar-backdrop"
          aria-label="Close navigation"
          onClick={() => setSidebarOpen(false)}
        />
      )}

      <aside className={`sidebar ${user?.role === "principal" ? "sidebar-principal" : "sidebar-school-admin"} ${sidebarOpen ? "sidebar-open" : ""}`}>
        <div className="brand">
          <div className="brand-mark">{schoolBranding.logoUrl ? <img src={schoolBranding.logoUrl} alt="" /> : schoolBrandInitial}</div>
          <div>
            <div className="brand-name">{schoolName}</div>
            <div className="brand-caption">{user?.role === "principal" ? "INSTITUTIONAL LEADERSHIP" : "SCHOOL ADMINISTRATION"}</div>
          </div>
          <button
            className="icon-button sidebar-close"
            onClick={() => setSidebarOpen(false)}
            aria-label="Close menu"
          >
            ×
          </button>
        </div>

        <div className="school-switcher">
          <div className="school-avatar">{schoolBranding?.logoUrl ? <img src={schoolBranding.logoUrl} alt="" /> : schoolBrandInitial}</div>
          <div className="school-info">
            <strong>{schoolName}</strong>
            <span>{user?.role === "principal" ? "Leadership workspace" : "School Admin workspace"}</span>
          </div>
          <span className="switcher-chevron">⌄</span>
        </div>

        <div className="navigation-tools">
          <label className="navigation-search">
            <UiIcon name="search" size={17} />
            <input type="search" aria-label="Search modules" placeholder="Search modules" value={navigationQuery} onChange={(event) => setNavigationQuery(event.target.value)} />
            {navigationQuery && <button type="button" aria-label="Clear module search" onClick={() => setNavigationQuery("")}>×</button>}
          </label>
          <button className="navigation-collapse-toggle" type="button" aria-label={sidebarCollapsed ? "Expand navigation" : "Collapse navigation"} aria-pressed={sidebarCollapsed} onClick={() => setSidebarCollapsed((value) => !value)}><UiIcon name="panel-left-close" size={17} /><span>{sidebarCollapsed ? "Expand sidebar" : "Collapse sidebar"}</span></button>
        </div>
        <nav className="navigation" aria-label="Main navigation">
          {filteredNavigation.some((item) => item.group === "Overview") && <div className="nav-section nav-section-overview"><button type="button" className={`nav-link nav-link-overview ${activePage === "Overview" ? "nav-link-active" : ""}`} aria-current={activePage === "Overview" ? "page" : undefined} onClick={() => selectPage("Overview")} title="Overview"><span className="nav-icon"><UiIcon name="dashboard" size={18} /></span><span>Overview</span></button></div>}
          {navigationGroups.map((group) => {
            const items = filteredNavigation.filter((item) => item.group === group);
            if (!items.length) return null;
            const expanded = navigationQuery.trim() ? true : !collapsedGroups[group];
            return <div className="nav-section" key={group}><button type="button" className="nav-heading nav-group-toggle" aria-expanded={expanded} onClick={() => toggleNavigationGroup(group)} title={group}><span>{group}</span><UiIcon name={expanded ? "chevron-down" : "chevron-right"} size={15} /></button>{expanded && items.map((item) => <button key={item.label} type="button" className={`nav-link ${activePage === item.label ? "nav-link-active" : ""}`} aria-label={item.label} aria-current={activePage === item.label ? "page" : undefined} onClick={() => selectPage(item.label)} title={item.label}><span className="nav-icon"><UiIcon name={item.icon} size={18} /></span><span>{item.label}</span></button>)}</div>;
          })}
          {navigationQuery.trim() && filteredNavigation.length === 0 && <p className="navigation-empty" role="status">No matching modules</p>}
        </nav>

        <div className="sidebar-footer">
          <div className="support-icon">?</div>
          <div>
            <strong>Need assistance?</strong>
            <span>Help & support</span>
          </div>
          <span className="footer-arrow">↗</span>
        </div>
      </aside>

      <main className="main-panel">
        <header className="topbar">
          <div className="topbar-left">
            <button
              className="icon-button menu-button"
              onClick={() => setSidebarOpen(true)}
              aria-label="Open navigation"
            >
              ☰
            </button>
            <div className="breadcrumb">
              <span>Workspace</span>
              <span className="breadcrumb-divider">/</span>
              <strong>{activePage}</strong>
            </div>
          </div>

          <div className="topbar-actions">
            <div className="academic-year">
              <span className="year-dot" />
              Academic year <strong>{activeAcademicYear?.name || "Not set"}</strong>
            </div>
            <button className="icon-button notification-button" aria-label="Notifications">
              ♧<span className="notification-dot" />
            </button>
            <div className="profile">
            <div className="profile-avatar">{initials}</div>
            <div className="profile-info">
              <strong>{fullName}</strong>
              <span>{user?.role?.replaceAll("_", " ") || "School user"}</span>
            </div>
              <span className="switcher-chevron">⌄</span>
            </div>
            <button
              className="logout-button"
              type="button"
              onClick={() => {
                void logout();
              }}
              title="Sign out"
            >
              Sign out
            </button>
          </div>
        </header>

        <div className="page-content">
          {activePage === "Overview" && (
            <div className="welcome-row">
              <div>
                <div className="eyebrow">{isPrincipal ? "LEADERSHIP WORKSPACE" : "SCHOOL ADMIN WORKSPACE"}</div>
                <h1>{isPrincipal ? "Good day, Principal" : "Good day, Administrator"}</h1>
                <p className="page-subtitle">{isPrincipal
                  ? "Your leadership view of school performance, people and decisions."
                  : "Your operational home for the people, programmes and daily running of the school."}</p>
              </div>
            </div>
          )}

          <div key={activePage} className="se-page-enter">
          {activePage === "Overview" ? (
            <SchoolDashboard accessToken={accessToken} academicYearId={activeAcademicYear?._id} onNavigate={selectPage} role={user?.role} />
          ) : activePage === "Students" ? (
  <StudentDirectory />
) : activePage === "Student Documents" ? (
  <StudentDocumentManagement />
) : activePage === "Guardians" ? (
  <GuardianDirectory />
) : activePage === "Teachers & Staff" ? (
  <StaffManagement />
 ) : activePage === "Academic Years" ? (
  <AcademicYearManagement />
) : activePage === "Academic Terms" ? (
  <AcademicTermsManagement />
) : activePage === "Class Curriculum" ? (
  <ClassCurriculumManagement />
) : activePage === "Classes" ? (
  <ClassesManagement />
) : activePage === "Sections" ? (
  <SectionsManagement />
) : activePage === "Enrollments" ? (
  <EnrollmentsManagement />
) : activePage === "Attendance" ? (
  <AttendanceManagement />
) : activePage === "Attendance Reports" ? (
  <AttendanceReports />
) : activePage === "Certificates & Reports" || activePage === "Reports" ? (
  <CertificatesReports />
) : activePage === "Subjects" ? (
  <SubjectManagement />
) : activePage === "Teacher Assignments" ? (
  <TeacherAssignments />
) : activePage === "Timetable" ? (
  <TimetableManagement />
 ) : activePage === "Examinations" ? (
  <ExaminationManagement />
) : activePage === "Result Approvals" ? (
   <ExaminationResultApprovals />
 ) : activePage === "Grading Scales" ? (
  <GradingScaleManagement />
) : activePage === "Homework & Classwork" ? (
  <HomeworkManagement />
) : activePage === "Announcements" ? (
  <AnnouncementManagement />
) : activePage === "Private Messages" ? (
  <MessagingWorkspace mode="admin" section="private" />
) : activePage === "Groups" ? (
  <MessagingWorkspace mode="admin" section="groups" />
) : activePage === "Messaging Oversight" ? (
  <MessagingWorkspace mode="admin" section="oversight" />
) : activePage === "Fees & Payments" ? (
  <FeeManagement />
 ) : activePage === "User Management" && user?.role === "school_admin" ? (
  <SchoolUserDirectory />
) : (
  <section className="content-card placeholder-page">
    <div className="placeholder-icon">▦</div>
    <h2>{activePage}</h2>
    <p>
      This section is part of the School ERP workspace. We’ll implement
      each module in its planned development phase.
    </p>
    <button
      className="primary-button"
      onClick={() => selectPage("Overview")}
    >
      Back to overview
    </button>
  </section>
          )}
          </div>

          <footer className="page-footer">
            <span>SchoolSuite <span className="footer-separator">·</span> School management workspace</span>
            <span>Secure, modular and built to grow.</span>
          </footer>
        </div>
      </main>
    </div>
  );
}

export default function App() {
  return (
    <ThemeProvider>
      <AuthProvider>
        <DashboardApp />
      </AuthProvider>
    </ThemeProvider>
  );
}
