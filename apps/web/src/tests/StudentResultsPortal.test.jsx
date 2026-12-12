import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";

const mocks = vi.hoisted(() => ({
  apiRequest: vi.fn(),
  logout: vi.fn(),
  user: { role: "parent", firstName: "Parent", lastName: "Account" },
  accessToken: "access-token",
}));

vi.mock("../lib/api.js", () => ({ apiRequest: mocks.apiRequest }));
vi.mock("../context/authContext.js", () => ({
  useAuth: () => ({ user: mocks.user, accessToken: mocks.accessToken, logout: mocks.logout }),
}));

import StudentResultsPortal from "../components/StudentResultsPortal.jsx";

describe("Guardian family workspace", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.user = { role: "parent", firstName: "Parent", lastName: "Account" };
    mocks.apiRequest.mockImplementation((path) => Promise.resolve(
      path === "/portal/notifications" ? { success: true, data: [], unreadCount: 0 }
        : path === "/portal/profile" ? { success: true, data: [{ student: { _id: "child-1", firstName: "Sahil", lastName: "Sharma", admissionNumber: "PEI-001" }, currentEnrollment: { classId: { name: "Class 2" }, sectionId: { name: "A" }, academicYearId: { name: "2026–27" } } }] }
          : { success: true, data: [] },
    ));
  });

  it("shows family overview, child records and family communications for parent accounts", async () => {
    render(<StudentResultsPortal />);
    expect(await screen.findByRole("heading", { name: "Your child’s school life" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Notices/ })).toBeInTheDocument();
    expect(within(screen.getByRole("navigation", { name: "Family portal navigation" })).getByRole("button", { name: /Notifications/ })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Messages" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Profile" })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Results" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Attendance" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Fees" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Homework (0)" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Your linked child" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Sahil Sharma/ })).toHaveClass("selected");
    fireEvent.click(within(screen.getByRole("navigation", { name: "Family portal navigation" })).getByRole("button", { name: /Notifications/ }));
    expect(await screen.findByText("FAMILY PORTAL")).toBeInTheDocument();
    expect(screen.queryByText("STUDENT PORTAL")).not.toBeInTheDocument();
    expect(mocks.apiRequest).toHaveBeenCalledWith("/portal/profile", expect.objectContaining({ accessToken: "access-token" }));
    expect(mocks.apiRequest).toHaveBeenCalledWith("/portal/announcements", expect.objectContaining({ accessToken: "access-token" }));
    expect(mocks.apiRequest).toHaveBeenCalledWith("/portal/notifications", expect.objectContaining({ accessToken: "access-token" }));
  });

  it("opens the parent–teacher messaging workspace from the family portal", async () => {
    render(<StudentResultsPortal />);
    expect(await screen.findByRole("heading", { name: "Your child’s school life" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Messages" }));
    expect(await screen.findByRole("heading", { name: "School Communications" })).toBeInTheDocument();
    await waitFor(() => {
      expect(mocks.apiRequest).toHaveBeenCalledWith("/messaging/unified/conversations", expect.objectContaining({ accessToken: "access-token" }));
      expect(mocks.apiRequest).toHaveBeenCalledWith("/messaging/unified/contacts", expect.objectContaining({ accessToken: "access-token" }));
    });
  });

  it("renders school notices returned by the parent communication endpoint", async () => {
    mocks.apiRequest.mockImplementation((path) => Promise.resolve({
      success: true,
      data: path === "/portal/profile" ? [{ student: { _id: "child-1", firstName: "Sahil", lastName: "Sharma", admissionNumber: "PEI-001" }, currentEnrollment: { classId: { name: "Class 2" }, sectionId: { name: "A" }, academicYearId: { name: "2026–27" } } }]
        : path === "/portal/announcements" ? [{
          _id: "notice-1", title: "Parent meeting", body: "Please attend the meeting on Friday.",
          category: "event", publishedAt: "2026-11-08T09:00:00.000Z",
        }] : [],
    }));
    render(<StudentResultsPortal />);
    await screen.findByRole("heading", { name: "Your child’s school life" });
    fireEvent.click(screen.getByRole("button", { name: /Notices/ }));
    expect(await screen.findByText("Parent meeting")).toBeInTheDocument();
    expect(screen.getByText("Please attend the meeting on Friday.")).toBeInTheDocument();
  });

  it("marks a parent notification as read", async () => {
    mocks.apiRequest.mockImplementation((path) => {
      if (path === "/portal/notifications") return Promise.resolve({
        success: true,
        data: [{ _id: "notification-a", title: "Parent meeting", body: "Please attend.", createdAt: "2026-11-09T09:00:00.000Z", readAt: null }],
        unreadCount: 1,
      });
      if (path === "/portal/notifications/notification-a/read") return Promise.resolve({ success: true, data: { readAt: "2026-11-09T10:00:00.000Z" } });
      return Promise.resolve({ success: true, data: [] });
    });
    render(<StudentResultsPortal />);
    fireEvent.click(screen.getByRole("button", { name: /Notifications/ }));
    expect(await screen.findByText("Parent meeting")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Mark as read" }));
    await waitFor(() => expect(screen.queryByRole("button", { name: "Mark as read" })).toBeNull());
    expect(mocks.apiRequest).toHaveBeenCalledWith("/portal/notifications/notification-a/read", {
      method: "PATCH", accessToken: "access-token",
    });
  });
});


describe("Student learning dashboard", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.user = { role: "student", firstName: "Hammad", lastName: "Malik" };
    mocks.apiRequest.mockImplementation((path) => Promise.resolve({
      success: true,
      data: path === "/portal/profile" ? [{
        student: { _id: "student-1", firstName: "Hammad", lastName: "Malik", admissionNumber: "PEI-001" },
        currentEnrollment: { classId: { name: "Class 8" }, sectionId: { name: "A" }, academicYearId: { name: "2026–27" } },
      }] : [],
      summary: path === "/portal/attendance" ? { present: 0, absent: 0, late: 0, excused: 0, marked: 0, percentage: null } : undefined,
      unreadCount: 0,
    }));
  });

  it("shows student quick access and returns to the dashboard from a section", async () => {
    render(<StudentResultsPortal />);
    expect(await screen.findByRole("heading", { name: "Learning dashboard" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Exam results/ })).toBeInTheDocument();
    expect(within(screen.getByRole("navigation", { name: "Student portal navigation" })).getByRole("button", { name: /Attendance/ })).toBeInTheDocument();
    expect(within(screen.getByRole("navigation", { name: "Student portal navigation" })).getByRole("button", { name: /Homework/ })).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /Exam results/ }));
    expect(await screen.findByRole("heading", { name: "No published results yet" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /Back to dashboard/ }));
    expect(await screen.findByRole("heading", { name: "Learning dashboard" })).toBeInTheDocument();
  });


  it("keeps every student destination directly visible in portal navigation", async () => {
    render(<StudentResultsPortal />);
    expect(await screen.findByRole("heading", { name: "Learning dashboard" })).toBeInTheDocument();
    const navigation = within(screen.getByRole("navigation", { name: "Student portal navigation" }));
    for (const label of ["Overview", "Results", "Attendance", /Homework/, "Fees", "Timetable", /Documents/, /Notices/, /Notifications/, "Messages"]) {
      expect(navigation.getByRole("button", { name: label })).toBeInTheDocument();
    }
  });

  it("shows Messages in the student dashboard and opens the unified inbox", async () => {
    render(<StudentResultsPortal />);
    expect(await screen.findByRole("heading", { name: "Learning dashboard" })).toBeInTheDocument();
    const messagesButton = screen.getByRole("button", { name: "Messages" });
    expect(messagesButton).toBeInTheDocument();
    fireEvent.click(messagesButton);
    expect(await screen.findByRole("heading", { name: "School Communications" })).toBeInTheDocument();
    await waitFor(() => {
      expect(mocks.apiRequest).toHaveBeenCalledWith("/messaging/unified/conversations", expect.objectContaining({ accessToken: "access-token" }));
      expect(mocks.apiRequest).toHaveBeenCalledWith("/messaging/unified/contacts", expect.objectContaining({ accessToken: "access-token" }));
      expect(mocks.apiRequest).toHaveBeenCalledWith("/messaging/unified/invitations", expect.objectContaining({ accessToken: "access-token" }));
    });
  });

  it("opens the student profile from the dashboard profile card", async () => {
    render(<StudentResultsPortal />);
    expect(await screen.findByRole("heading", { name: "Learning dashboard" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /View profile/ }));
    expect(await screen.findByRole("heading", { name: "Hammad Malik" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Back to dashboard/ })).toBeInTheDocument();
  });
});


describe("Student dashboard clarity", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.user = { role: "student", firstName: "Hammad", lastName: "Malik" };
    mocks.apiRequest.mockImplementation((path) => Promise.resolve({
      success: true,
      data: path === "/portal/profile" ? [{ student: { _id: "student-1", firstName: "Hammad", lastName: "Malik" }, currentEnrollment: { classId: { name: "Class 2" }, sectionId: { name: "B" }, academicYearId: { name: "2026–27" } } }] : path === "/portal/attendance" ? [{ _id: "a1", date: "2026-12-01T00:00:00.000Z", status: "present" }, { _id: "a2", date: "2026-12-02T00:00:00.000Z", status: "present" }, { _id: "a3", date: "2026-12-03T00:00:00.000Z", status: "present" }, { _id: "a4", date: "2026-12-04T00:00:00.000Z", status: "absent" }] : [],
      summary: path === "/portal/attendance" ? { present: 3, absent: 1, late: 0, excused: 0, marked: 4, percentage: 75 } : undefined,
      unreadCount: 0,
    }));
  });

  it("keeps overall attendance visible when the recent weekly activity window is empty", async () => {
    render(<StudentResultsPortal />);
    expect(await screen.findByRole("heading", { name: "Learning dashboard" })).toBeInTheDocument();
    expect(screen.getByText("75%")).toBeInTheDocument();
    expect(screen.getByText(/No attendance records in the last 7 days/)).toBeInTheDocument();
  });
});
