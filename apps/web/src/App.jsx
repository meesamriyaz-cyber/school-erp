
import { useEffect, useState } from "react";
import { UiIcon } from "./components/UiIcon.jsx";
import { apiRequest } from "./lib/api.js";
import "./theme/tokens.css";
import "./App.css";
import "./components/ui/ui.css";
import "./components/Phase7Management.css";
import "./workspace-foundation.css";
import { AuthProvider } from "./context/AuthContext.jsx";
import { ThemeSwitcher } from "./components/ui/ThemeSwitcher.jsx";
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
const navigation = [
  { label: "Overview", icon: "dashboard", section: "MAIN" },
  { label: "Students", icon: "users", section: "MAIN" },
  { label: "Student Documents", icon: "file", section: "MAIN" },
  { label: "Guardians", icon: "user", section: "MAIN" },
  { label: "Teachers & Staff", icon: "graduation", section: "MAIN" },
  { label: "Announcements", icon: "megaphone", section: "MAIN" },
  { label: "Messaging Oversight", icon: "message", section: "MAIN" },
  { label: "Academic Years", icon: "calendar", section: "ACADEMICS" },
  { label: "Academic Terms", icon: "calendar-range", section: "ACADEMICS" },
  { label: "Classes", icon: "school", section: "ACADEMICS" },
  { label: "Sections", icon: "layers", section: "ACADEMICS" },
  { label: "Enrollments", icon: "clipboard-list", section: "ACADEMICS" },
  { label: "Attendance", icon: "check", section: "ACADEMICS" },
  { label: "Attendance Reports", icon: "clipboard-check", section: "ACADEMICS" },
  { label: "Certificates & Reports", icon: "award", section: "ACADEMICS" },
  { label: "Subjects", icon: "book", section: "ACADEMICS" },
  { label: "Class Curriculum", icon: "book", section: "ACADEMICS" },
  { label: "Teacher Assignments", icon: "user-cog", section: "ACADEMICS" },
  { label: "Timetable", icon: "calendar", section: "ACADEMICS" },
  { label: "Examinations", icon: "file", section: "ACADEMICS" },
  { label: "Grading Scales", icon: "layers", section: "ACADEMICS" },
  { label: "Homework & Classwork", icon: "clipboard-check", section: "ACADEMICS" },
  { label: "Fees & Payments", icon: "wallet", section: "FINANCE" },
  { label: "User Management", icon: "shield", section: "SYSTEM" },
];


function DashboardApp() {
   const { status, user, schoolContext, logout, accessToken } = useAuth();
   const [activeAcademicYear, setActiveAcademicYear] = useState(null);
   const [activePage, setActivePage] = useState("Overview");
   const [sidebarOpen, setSidebarOpen] = useState(false);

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
    return <LoginPage />;
  }

  if (user?.role === "student" || user?.role === "parent") {
    return <StudentResultsPortal />;
  }

  if (user?.role === "teacher") {
    return <TeacherTimetablePortal />;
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
  };

  return (
    <div className={`erp-shell erp-shell-${user?.role === "principal" ? "principal" : "school-admin"} ${user?.role === "school_admin" ? "erp-shell-school-admin-redesign" : ""}`}>
      {sidebarOpen && (
        <button
          className="sidebar-backdrop"
          aria-label="Close navigation"
          onClick={() => setSidebarOpen(false)}
        />
      )}

      <aside className={`sidebar ${user?.role === "principal" ? "sidebar-principal" : "sidebar-school-admin"} ${sidebarOpen ? "sidebar-open" : ""}`}>
        <div className="brand">
          <div className="brand-mark">S</div>
          <div>
            <div className="brand-name">School<span>Suite</span></div>
            <div className="brand-caption">{user?.role === "principal" ? "INSTITUTIONAL LEADERSHIP" : "SCHOOL MANAGEMENT"}</div>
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
          <div className="school-avatar">S</div>
          <div className="school-info">
            <strong>{schoolName}</strong>
            <span>{user?.role === "principal" ? "Leadership workspace" : "Administration workspace"}</span>
          </div>
          <span className="switcher-chevron">⌄</span>
        </div>

        <nav className="navigation" aria-label="Main navigation">
          {["MAIN", "ACADEMICS", "FINANCE", "SYSTEM"].map((section) => (
            <div className={`nav-section nav-section-${section.toLowerCase()}`} key={section}>
              <div className="nav-heading">{section}</div>
              {navigation
                .filter((item) => item.section === section)
                .filter((item) => item.label !== "User Management" || user?.role === "school_admin")
                .map((item) => (
                  <button
                    key={item.label}
                    className={`nav-link ${activePage === item.label ? "nav-link-active" : ""}`}
                    onClick={() => selectPage(item.label)}
                  >
                    <span className="nav-icon"><UiIcon name={item.icon} size={18} /></span>
                    <span>{item.label}</span>
                    {item.label === "Students" && (
                      <span className="nav-badge">01</span>
                    )}
                  </button>
                ))}
            </div>
          ))}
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
            <ThemeSwitcher compact />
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
          <div className="welcome-row">
            <div>
              <div className="eyebrow">{user?.role === "principal" ? "LEADERSHIP WORKSPACE" : "ADMINISTRATION WORKSPACE"}</div>
              <h1>{activePage === "Overview" ? (user?.role === "principal" ? "Good day, Principal" : "Good day, Administrator") : activePage}</h1>
              <p className="page-subtitle">
                {activePage === "Overview"
                  ? "Here’s an overview of your school management workspace."
                  : `Manage ${activePage.toLowerCase()} in your school workspace.`}
              </p>
            </div>
          </div>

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
) : activePage === "Grading Scales" ? (
  <GradingScaleManagement />
) : activePage === "Homework & Classwork" ? (
  <HomeworkManagement />
) : activePage === "Announcements" ? (
  <AnnouncementManagement />
) : activePage === "Messaging Oversight" ? (
  <MessagingWorkspace mode="admin" />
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
