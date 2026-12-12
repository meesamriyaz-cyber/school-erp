import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import App from "../App.jsx";
import { useAuth } from "../context/authContext.js";
import { apiRequest } from "../lib/api.js";

vi.mock("../context/AuthContext.jsx", () => ({
  AuthProvider: ({ children }) => <>{children}</>,
}));
vi.mock("../context/authContext.js", () => ({ useAuth: vi.fn() }));
vi.mock("../lib/api.js", () => ({ apiRequest: vi.fn() }));
vi.mock("../components/LoginPage.jsx", () => ({ default: () => <h1>Login page displayed</h1> }));
vi.mock("../components/StudentDirectory.jsx", () => ({ default: () => <h2>Student directory displayed</h2> }));
vi.mock("../components/GuardianDirectory.jsx", () => ({ default: () => <h2>Guardian directory displayed</h2> }));
vi.mock("../components/AcademicYearManagement.jsx", () => ({ default: () => <h2>Academic year management displayed</h2> }));
vi.mock("../components/ClassesManagement.jsx", () => ({ default: () => <h2>Classes management displayed</h2> }));
vi.mock("../components/SectionsManagement.jsx", () => ({ default: () => <h2>Sections management displayed</h2> }));
vi.mock("../components/EnrollmentsManagement.jsx", () => ({ default: () => <h2>Enrollments management displayed</h2> }));
vi.mock("../components/AttendanceManagement.jsx", () => ({ default: () => <h2>Attendance management displayed</h2> }));
vi.mock("../components/SubjectManagement.jsx", () => ({ default: () => <h2>Subject management displayed</h2> }));
vi.mock("../components/TeacherAssignments.jsx", () => ({ default: () => <h2>Teacher assignments displayed</h2> }));
vi.mock("../components/TimetableManagement.jsx", () => ({ default: () => <h2>Timetable management displayed</h2> }));
vi.mock("../components/GradingScaleManagement.jsx", () => ({ default: () => <h2>Grading scale management displayed</h2> }));
vi.mock("../components/PlatformAdminWorkspace.jsx", () => ({ default: () => <h1>Platform Administrator workspace displayed</h1> }));
vi.mock("../components/SchoolUserDirectory.jsx", () => ({ default: () => <h2>School user directory displayed</h2> }));
vi.mock("../components/AnnouncementManagement.jsx", () => ({ default: () => <h2>Announcement management displayed</h2> }));
vi.mock("../components/SchoolDashboard.jsx", () => ({ default: ({ onNavigate }) => <section><button onClick={() => onNavigate("Students")}>Explore students</button><button onClick={() => onNavigate("Students")}>Student management</button><button onClick={() => onNavigate("User Management")}>Open hidden admin module</button></section> }));


const schoolAdmin = (overrides = {}) => ({
  status: "authenticated",
  accessToken: "test-access-token",
  user: { firstName: "Ayaan", lastName: "Khan", role: "school_admin" },
  schoolContext: { school: { name: "Green Valley School" } },
  logout: vi.fn(),
  ...overrides,
});

const openNavigationGroup = async (user, group) => {
  const toggle = screen.getByRole("button", { name: group });
  if (toggle.getAttribute("aria-expanded") !== "true") {
    await user.click(toggle);
  }
};

describe("App", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    window.localStorage.clear();
    window.history.replaceState({}, "", "/");
    apiRequest.mockResolvedValue({ success: true, data: [] });
  });

  it("redirects a returning visitor from the root to their saved school", async () => {
    window.localStorage.setItem("school-erp:last-school-slug", "green-valley");
    useAuth.mockReturnValue({ status: "unauthenticated", user: null, schoolContext: null, logout: vi.fn() });
    render(<App />);
    await waitFor(() => expect(window.location.pathname).toBe("/green-valley"));
    expect(screen.getByRole("heading", { name: "Login page displayed" })).toBeInTheDocument();
  });

  it("keeps a directly opened school URL instead of overriding it with the saved school", () => {
    window.localStorage.setItem("school-erp:last-school-slug", "green-valley");
    window.history.replaceState({}, "", "/payam-education");
    useAuth.mockReturnValue({ status: "unauthenticated", user: null, schoolContext: null, logout: vi.fn() });
    render(<App />);
    expect(window.location.pathname).toBe("/payam-education");
    expect(window.localStorage.getItem("school-erp:last-school-slug")).toBe("green-valley");
  });

  it("shows school entry when the remembered slug is invalid", async () => {
    window.localStorage.setItem("school-erp:last-school-slug", "platform");
    useAuth.mockReturnValue({ status: "unauthenticated", user: null, schoolContext: null, logout: vi.fn() });
    render(<App />);
    expect(await screen.findByRole("heading", { name: "Find your school" })).toBeInTheDocument();
    expect(window.location.pathname).toBe("/");
  });
  it("routes platform administrators to the separate platform workspace", () => {
    useAuth.mockReturnValue(schoolAdmin({
      user: { firstName: "Platform", lastName: "Admin", role: "platform_admin", tenantId: null },
      schoolContext: null,
    }));
    render(<App />);
    expect(screen.getByRole("heading", { name: "Platform Administrator workspace displayed" })).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "Good day, Administrator" })).not.toBeInTheDocument();
  });

  it("shows the session loading screen", () => {
    useAuth.mockReturnValue({ status: "loading", user: null, schoolContext: null, logout: vi.fn() });
    render(<App />);
    expect(screen.getByText(/Restoring your session/)).toBeInTheDocument();
  });

  it("shows school entry when unauthenticated at the root route", () => {
    useAuth.mockReturnValue({ status: "unauthenticated", user: null, schoolContext: null, logout: vi.fn() });
    render(<App />);
    expect(screen.getByRole("heading", { name: "Find your school" })).toBeInTheDocument();
    expect(screen.getByRole("textbox", { name: "School URL" })).toBeInTheDocument();
  });

  it("shows the authenticated dashboard and user details", () => {
    useAuth.mockReturnValue(schoolAdmin());
    render(<App />);
    expect(screen.getByRole("button", { name: "Explore students" })).toBeInTheDocument();
    expect(screen.getAllByText("Green Valley School")).toHaveLength(1);
    expect(screen.getByText("Ayaan Khan")).toBeInTheDocument();
    expect(screen.getByText("school admin")).toBeInTheDocument();
  });

  it("opens the student directory from dashboard navigation", async () => {
    const user = userEvent.setup();
    useAuth.mockReturnValue(schoolAdmin());
    render(<App />);
    await user.click(screen.getByRole("button", { name: /Explore students/ }));
    expect(screen.getByRole("heading", { name: "Student directory displayed" })).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "Students" })).not.toBeInTheDocument();
  });

  it("does not present inactive notifications, profile-menu or support controls", () => {
    useAuth.mockReturnValue(schoolAdmin());
    render(<App />);
    expect(screen.queryByRole("button", { name: "Notifications" })).not.toBeInTheDocument();
    expect(screen.queryByText("Help & support")).not.toBeInTheDocument();
    expect(document.querySelector(".topbar .profile .switcher-chevron")).toBeNull();
    expect(screen.getByRole("button", { name: "Sign out" })).toBeInTheDocument();
  });

  it("calls logout when Sign out is clicked", async () => {
    const user = userEvent.setup();
    const logout = vi.fn();
    useAuth.mockReturnValue(schoolAdmin({ logout }));
    render(<App />);
    await user.click(screen.getByRole("button", { name: "Sign out" }));
    expect(logout).toHaveBeenCalledTimes(1);
  });

  it("presents School Admin communications as one workspace destination", async () => {
    const user = userEvent.setup();
    useAuth.mockReturnValue(schoolAdmin());
    render(<App />);
    await openNavigationGroup(user, "Communication");
    expect(screen.getByRole("button", { name: "Communications" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Private Messages" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Groups" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Messaging Oversight" })).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Communications" }));
    expect(screen.getByRole("navigation", { name: "Communications sections" })).toBeInTheDocument();
  });

  it("opens Attendance management from academic navigation", async () => {
    const user = userEvent.setup();
    useAuth.mockReturnValue(schoolAdmin());
    render(<App />);
    await openNavigationGroup(user, "Daily operations");
    await user.click(screen.getByRole("button", { name: /^Attendance$/ }));
    expect(screen.getByRole("heading", { name: "Attendance management displayed" })).toBeInTheDocument();
  });

 it("shows an unavailable message when the authenticated user has no role", () => {
  useAuth.mockReturnValue({
    status: "authenticated",
    user: {},
    schoolContext: null,
    logout: vi.fn(),
  });

  render(<App />);

  expect(
    screen.getByRole("heading", { name: "Workspace unavailable" }),
  ).toBeInTheDocument();

  expect(
    screen.queryByRole("button", { name: "Students" }),
  ).not.toBeInTheDocument();
});

  it("opens mobile navigation and closes it after selecting a page", async () => {
    const user = userEvent.setup();
    useAuth.mockReturnValue(schoolAdmin());
    render(<App />);
    await user.click(screen.getByRole("button", { name: "Open navigation" }));
    expect(screen.getByRole("button", { name: "Close navigation" })).toBeInTheDocument();
    await openNavigationGroup(user, "People & records");
    await user.click(screen.getByRole("button", { name: "Guardians" }));
    expect(screen.queryByRole("button", { name: "Close navigation" })).not.toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Guardian directory displayed" })).toBeInTheDocument();
  });

  it("closes mobile navigation using the close menu button", async () => {
    const user = userEvent.setup();
    useAuth.mockReturnValue(schoolAdmin());
    render(<App />);
    await user.click(screen.getByRole("button", { name: "Open navigation" }));
    await user.click(screen.getByRole("button", { name: "Close menu" }));
    expect(screen.queryByRole("button", { name: "Close navigation" })).not.toBeInTheDocument();
  });

  it("opens the school-wide guardian directory from navigation", async () => {
    const user = userEvent.setup();
    useAuth.mockReturnValue(schoolAdmin());
    render(<App />);
    await openNavigationGroup(user, "People & records");
    await user.click(screen.getByRole("button", { name: "Guardians" }));
    expect(screen.getByRole("heading", { name: "Guardian directory displayed" })).toBeInTheDocument();
  });

  it("opens the student directory from Student management", async () => {
    const user = userEvent.setup();
    useAuth.mockReturnValue(schoolAdmin());
    render(<App />);
    await user.click(screen.getByRole("button", { name: /Student management/ }));
    expect(screen.getByRole("heading", { name: "Student directory displayed" })).toBeInTheDocument();
  });

  it("closes mobile navigation using the backdrop and returns to overview", async () => {
    const user = userEvent.setup();
    useAuth.mockReturnValue(schoolAdmin());
    render(<App />);
    await user.click(screen.getByRole("button", { name: "Open navigation" }));
    await user.click(screen.getByRole("button", { name: "Close navigation" }));
    expect(screen.queryByRole("button", { name: "Close navigation" })).not.toBeInTheDocument();
    await openNavigationGroup(user, "Daily operations");
    await user.click(screen.getByRole("button", { name: /^Attendance$/ }));
    await user.click(screen.getByRole("button", { name: "Overview" }));
    expect(screen.getByRole("button", { name: "Explore students" })).toBeInTheDocument();
  });

  it("shows the active academic year and opens its management page", async () => {
    const user = userEvent.setup();
    apiRequest.mockResolvedValue({ success: true, data: [{
      _id: "year-active", name: "2026-2027", startDate: "2026-04-01T00:00:00.000Z",
      endDate: "2027-03-31T00:00:00.000Z", status: "active",
    }] });
    useAuth.mockReturnValue(schoolAdmin());
    render(<App />);
    expect((await screen.findAllByText("2026-2027")).length).toBeGreaterThanOrEqual(1);
    await openNavigationGroup(user, "Academic setup");
    await user.click(screen.getByRole("button", { name: /Academic Years/ }));
    expect(screen.getByRole("heading", { name: "Academic year management displayed" })).toBeInTheDocument();
  });

  it("opens Classes management from academic navigation", async () => {
    const user = userEvent.setup();
    useAuth.mockReturnValue(schoolAdmin());
    render(<App />);
    await openNavigationGroup(user, "Academic setup");
    await user.click(screen.getByRole("button", { name: /^Classes$/ }));
    expect(screen.getByRole("heading", { name: "Classes management displayed" })).toBeInTheDocument();
  });

  it("opens Sections management from academic navigation", async () => {
    const user = userEvent.setup();
    useAuth.mockReturnValue(schoolAdmin());
    render(<App />);
    await openNavigationGroup(user, "Academic setup");
    await user.click(screen.getByRole("button", { name: /^Sections$/ }));
    expect(screen.getByRole("heading", { name: "Sections management displayed" })).toBeInTheDocument();
  });

  it("opens Subject management from academic navigation", async () => {
    const user = userEvent.setup();
    useAuth.mockReturnValue(schoolAdmin());
    render(<App />);
    await openNavigationGroup(user, "Academic setup");
    await user.click(screen.getByRole("button", { name: /^Subjects$/ }));
    expect(screen.getByRole("heading", { name: "Subject management displayed" })).toBeInTheDocument();
  });

  it("opens Teacher Assignments from academic navigation", async () => {
    const user = userEvent.setup();
    useAuth.mockReturnValue(schoolAdmin());
    render(<App />);
    await openNavigationGroup(user, "Academic setup");
    await user.click(screen.getByRole("button", { name: /^Teacher Assignments$/ }));
    expect(screen.getByRole("heading", { name: "Teacher assignments displayed" })).toBeInTheDocument();
  });

  it("opens Grading Scales from academic navigation", async () => {
    const user = userEvent.setup();
    useAuth.mockReturnValue(schoolAdmin());
    render(<App />);
    await openNavigationGroup(user, "Daily operations");
    await user.click(screen.getByRole("button", { name: /^Grading Scales$/ }));
    expect(screen.getByRole("heading", { name: "Grading scale management displayed" })).toBeInTheDocument();
  });

  it("opens Timetable management from academic navigation", async () => {
    const user = userEvent.setup();
    useAuth.mockReturnValue(schoolAdmin());
    render(<App />);
    await openNavigationGroup(user, "Daily operations");
    await user.click(screen.getByRole("button", { name: /^Timetable$/ }));
    expect(screen.getByRole("heading", { name: "Timetable management displayed" })).toBeInTheDocument();
  });

  it("opens Enrollments management from academic navigation", async () => {
    const user = userEvent.setup();
    useAuth.mockReturnValue(schoolAdmin());
    render(<App />);
    await openNavigationGroup(user, "Academic setup");
    await user.click(screen.getByRole("button", { name: /^Enrollments$/ }));
    expect(screen.getByRole("heading", { name: "Enrollments management displayed" })).toBeInTheDocument();
  });
 it("does not expose the school administration dashboard to teachers", () => {
  useAuth.mockReturnValue(schoolAdmin({
    user: {
      firstName: "Ayaan",
      lastName: "Khan",
      role: "teacher",
    },
  }));

  render(<App />);

  expect(
    screen.queryByRole("button", { name: "Students" }),
  ).not.toBeInTheDocument();
});

it("does not expose the school administration dashboard to students", () => {
  useAuth.mockReturnValue(schoolAdmin({
    user: {
      firstName: "Ayaan",
      lastName: "Khan",
      role: "student",
    },
  }));

  render(<App />);

  expect(
    screen.queryByRole("button", { name: "Students" }),
  ).not.toBeInTheDocument();
});

it("opens announcements from the school administration navigation", async () => {
  useAuth.mockReturnValue(schoolAdmin());
  const user = userEvent.setup();
  render(<App />);
  await user.click(screen.getByRole("button", { name: "Announcements" }));
  expect(screen.getByRole("heading", { name: "Announcement management displayed" })).toBeInTheDocument();
});

  it("rejects dashboard shortcut navigation to modules outside the authenticated workspace allow-list", async () => {
    const user = userEvent.setup();
    useAuth.mockReturnValue(schoolAdmin({
      user: { firstName: "Principal", lastName: "User", role: "principal" },
    }));
    render(<App />);
    await user.click(screen.getByRole("button", { name: "Open hidden admin module" }));
    expect(screen.queryByRole("heading", { name: "School user directory displayed" })).not.toBeInTheDocument();
    expect(screen.getByText("INSTITUTIONAL LEADERSHIP")).toBeInTheDocument();
  });

  it("hides school-admin-only user management and unfinished settings from principals", () => {
    useAuth.mockReturnValue(schoolAdmin({
      user: { firstName: "Principal", lastName: "User", role: "principal" },
    }));
    render(<App />);
    expect(screen.queryByRole("button", { name: "User Management" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Settings" })).not.toBeInTheDocument();
  });

  it("opens the school user directory from the administration navigation", async () => {
  useAuth.mockReturnValue(schoolAdmin());
  const user = userEvent.setup();
  render(<App />);

  await user.click(screen.getByRole("button", { name: "User Management" }));

  expect(
    screen.getByRole("heading", { name: "School user directory displayed" }),
  ).toBeInTheDocument();
});


  it("keeps school user administration exclusive to school administrators", async () => {
    useAuth.mockReturnValue(schoolAdmin());
    const { unmount } = render(<App />);
    expect(screen.getByRole("button", { name: "User Management" })).toBeInTheDocument();
    unmount();

    useAuth.mockReturnValue(schoolAdmin({
      user: { firstName: "Principal", lastName: "User", role: "principal" },
    }));
    render(<App />);
    expect(screen.queryByRole("button", { name: "User Management" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Settings" })).not.toBeInTheDocument();
    await openNavigationGroup(userEvent.setup(), "Performance & approvals");
    expect(screen.getByRole("button", { name: "Attendance Reports" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /^Attendance$/ })).not.toBeInTheDocument();
  });


  it("renders a distinct principal leadership shell without school-admin controls", () => {
    useAuth.mockReturnValue(schoolAdmin({
      user: { firstName: "Principal", lastName: "User", role: "principal" },
    }));
    const { container } = render(<App />);
    expect(container.querySelector(".erp-shell-principal")).toBeInTheDocument();
    expect(container.querySelector(".erp-shell-school-admin-redesign")).not.toBeInTheDocument();
    expect(container.querySelector(".sidebar-principal")).toBeInTheDocument();
    expect(screen.getByText("INSTITUTIONAL LEADERSHIP")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "User Management" })).not.toBeInTheDocument();
  });

  it("renders the school administrator operational shell and retains user management", () => {
    useAuth.mockReturnValue(schoolAdmin());
    const { container } = render(<App />);
    expect(container.querySelector(".erp-shell-school-admin")).toBeInTheDocument();
    expect(container.querySelector(".erp-shell-school-admin-redesign")).toBeInTheDocument();
    expect(container.querySelector(".sidebar-school-admin")).toBeInTheDocument();
    expect(screen.getByText("SCHOOL ADMINISTRATION")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "User Management" })).toBeInTheDocument();
  });

});
describe("hybrid school workspace navigation", () => {
  beforeEach(() => { vi.clearAllMocks(); apiRequest.mockResolvedValue({ success:true,data:[] }); });
  it("groups modules and searches the authorized module list", async () => {
    const user=userEvent.setup(); useAuth.mockReturnValue(schoolAdmin()); render(<App />);
    expect(screen.getByRole("button",{name:"People & records"})).toHaveAttribute("aria-expanded","true");
    await user.type(screen.getByRole("searchbox",{name:"Search modules"}),"timetable");
    expect(screen.getByRole("button",{name:"Timetable"})).toBeInTheDocument();
    expect(screen.queryByRole("button",{name:"Students"})).not.toBeInTheDocument();
    await user.clear(screen.getByRole("searchbox",{name:"Search modules"}));
    expect(screen.getByRole("button",{name:"Students"})).toBeInTheDocument();
  });
  it("keeps User Management out of Principal navigation and search", async () => {
    const user=userEvent.setup(); useAuth.mockReturnValue(schoolAdmin({user:{firstName:"Principal",role:"principal"}})); render(<App />);
    expect(screen.queryByRole("button",{name:"User Management"})).not.toBeInTheDocument();
    await user.type(screen.getByRole("searchbox",{name:"Search modules"}),"user");
    expect(screen.queryByRole("button",{name:"User Management"})).not.toBeInTheDocument();
    expect(screen.getByText("No matching modules")).toBeInTheDocument();
  });
  it("collapses the sidebar to an accessible compact rail", async () => {
    const user=userEvent.setup(); useAuth.mockReturnValue(schoolAdmin()); render(<App />);
    await user.click(screen.getByRole("button",{name:"Collapse navigation"}));
    expect(screen.getByRole("button",{name:"Expand navigation"})).toHaveAttribute("aria-pressed","true");
  });


  it("organizes School Admin navigation into administrative information architecture", () => {
    useAuth.mockReturnValue(schoolAdmin());
    render(<App />);
    expect(screen.getByRole("navigation", { name: "Main navigation" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "People & records" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Academic setup" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Daily operations" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Finance" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Communication" })).toBeInTheDocument();
    expect(screen.getByText("SCHOOL ADMINISTRATION")).toBeInTheDocument();
    expect(screen.queryByText("School Admin workspace")).not.toBeInTheDocument();
  });

});