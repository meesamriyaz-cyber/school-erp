import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import SchoolDashboard from "../components/SchoolDashboard.jsx";
import { apiRequest } from "../lib/api.js";

vi.mock("../lib/api.js", () => ({ apiRequest: vi.fn() }));

const report = {
  generatedAt: "2026-11-10T08:00:00.000Z",
  academicYear: { id: "year-1", name: "2026-2027", status: "active" },
  students: { total: 120, active: 115 },
  enrollments: { active: 115, completed: 4, transferred: 1, withdrawn: 0, total: 120 },
  staff: { totalActive: 18, teaching: 14, nonTeaching: 4 },
  attendance: {
    date: "2026-11-10",
    today: { present: 100, absent: 10, late: 5, excused: 2, marked: 117, attended: 105, percentage: 91.3 },
    trend: [{ month: "2026-11", present: 100, late: 5, absent: 10, excused: 2, marked: 117 }],
  },
  fees: { posted: 50000, reversed: 2000, net: 48000, outstanding: 12000 },
  examinations: {
    published: 2,
    latestResult: { examinationId: "exam-1", name: "Term 1", averagePercentage: 76.5, passed: 90, failed: 10, students: 100, passRate: 90 },
  },
};

describe("SchoolDashboard", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    apiRequest.mockResolvedValue({ success: true, data: report });
  });
  afterEach(() => cleanup());

  it("renders live school, attendance, staff and operational finance indicators", async () => {
    render(<SchoolDashboard accessToken="token" academicYearId="year-1" />);
    expect(await screen.findByText("School at a glance")).toBeInTheDocument();
    expect(screen.getAllByText("115").length).toBeGreaterThanOrEqual(1);
    expect(screen.getByText("Current academic year balance")).toBeInTheDocument();
    expect(screen.getByText("₹48,000")).toBeInTheDocument();
    expect(apiRequest).toHaveBeenCalledWith("/reports/dashboard?academicYearId=year-1", expect.objectContaining({ accessToken: "token" }));
  });

  it("shows the school administrator finance KPI without duplicating module navigation", async () => {
    const onNavigate = vi.fn();
    render(<SchoolDashboard accessToken="token" academicYearId="year-1" onNavigate={onNavigate} role="school_admin" />);
    expect(await screen.findByRole("region", { name: "School key performance indicators" })).toBeInTheDocument();
    expect(screen.getByRole("region", { name: "School key performance indicators" }).querySelectorAll(".school-dashboard-stat")).toHaveLength(4);
    expect(screen.queryByRole("region", { name: "School operations shortcuts" })).not.toBeInTheDocument();
    expect(screen.getByText("Fees outstanding")).toBeInTheDocument();
    expect(screen.getAllByText("₹12,000")).toHaveLength(1);
    expect(screen.getByRole("heading", { name: "Payment activity" })).toBeInTheDocument();
    expect(screen.getByText("Net collections")).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "Academic performance" })).not.toBeInTheDocument();
    expect(onNavigate).not.toHaveBeenCalled();
  });

  it("refreshes the dashboard snapshot without clearing the current view", async () => {
    const user = userEvent.setup();
    let finishRefresh;
    render(<SchoolDashboard accessToken="token" academicYearId="year-1" />);
    expect(await screen.findByText("School at a glance")).toBeInTheDocument();

    apiRequest.mockReturnValueOnce(new Promise((resolve) => { finishRefresh = resolve; }));
    await user.click(screen.getByRole("button", { name: "Refresh dashboard" }));

    expect(screen.getByText("School at a glance")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Refresh dashboard" })).toBeDisabled();
    finishRefresh({ success: true, data: report });
    await waitFor(() => expect(screen.getByRole("button", { name: "Refresh dashboard" })).toBeEnabled());
    expect(apiRequest).toHaveBeenCalledTimes(2);
  });

  it("keeps the principal overview free of school-admin-only shortcuts", async () => {
    render(<SchoolDashboard accessToken="token" academicYearId="year-1" role="principal" />);
    expect(await screen.findByText("Institutional performance")).toBeInTheDocument();
    expect(screen.queryByRole("region", { name: "School operations shortcuts" })).not.toBeInTheDocument();
    expect(screen.queryByText("Fees outstanding")).not.toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Academic performance" })).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "Payment activity" })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Review attendance/ })).toBeInTheDocument();
  });

  it("navigates to attendance reports from the dashboard", async () => {
    const user = userEvent.setup();
    const onNavigate = vi.fn();
    render(<SchoolDashboard accessToken="token" academicYearId="year-1" onNavigate={onNavigate} />);
    await user.click(await screen.findByRole("button", { name: "Attendance reports →" }));
    expect(onNavigate).toHaveBeenCalledWith("Attendance Reports");
  });

  it("shows an actionable error and retries the analytics request", async () => {
    const user = userEvent.setup();
    apiRequest.mockRejectedValueOnce(new Error("Dashboard unavailable")).mockResolvedValueOnce({ success: true, data: report });
    render(<SchoolDashboard accessToken="token" academicYearId="year-1" />);
    expect(await screen.findByRole("alert")).toHaveTextContent("Dashboard unavailable");
    await user.click(screen.getByRole("button", { name: "Retry" }));
    await waitFor(() => expect(screen.getByText("School at a glance")).toBeInTheDocument());
    expect(apiRequest).toHaveBeenCalledTimes(2);
  });

  it("keeps module destinations in the main navigation instead of dashboard shortcuts", async () => {
    const onNavigate = vi.fn();
    render(<SchoolDashboard accessToken="token" academicYearId="year-1" onNavigate={onNavigate} role="school_admin" />);
    await screen.findByText("School at a glance");
    expect(screen.queryByRole("region", { name: "School operations shortcuts" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Guardians|Enrollments|User management|Fees & payments/i })).not.toBeInTheDocument();
    expect(onNavigate).not.toHaveBeenCalled();
  });


  it("distinguishes an unrecorded attendance day from a zero-percent attendance rate", async () => {
    apiRequest.mockImplementation((path) => path.startsWith("/reports/dashboard")
      ? Promise.resolve({ success: true, data: {
          ...report,
          attendance: { ...report.attendance, today: null },
        } })
      : Promise.resolve({ success: true, data: [] }));
    render(<SchoolDashboard accessToken="token" academicYearId="year-1" role="principal" />);
    expect(await screen.findByText("Not recorded")).toBeInTheDocument();
    expect(screen.getByText("No attendance records captured today")).toBeInTheDocument();
    expect(screen.getByText("No attendance activity has been submitted today")).toBeInTheDocument();
  });

  it("explains when the attendance trend contains only one month", async () => {
    render(<SchoolDashboard accessToken="token" academicYearId="year-1" role="principal" />);
    expect(await screen.findByText("Institutional performance")).toBeInTheDocument();
    expect(screen.getByText("A trend will appear as more months are recorded.")).toBeInTheDocument();
  });


  it("does not present zero attendance records as confirmed zero present, late and absent counts", async () => {
    apiRequest.mockImplementation((path) => path.startsWith("/reports/dashboard")
      ? Promise.resolve({ success: true, data: {
          ...report,
          attendance: { ...report.attendance, today: { present: 0, absent: 0, late: 0, marked: 0, percentage: null } },
        } })
      : Promise.resolve({ success: true, data: [] }));
    render(<SchoolDashboard accessToken="token" academicYearId="year-1" role="principal" />);
    expect(await screen.findByText("Not recorded")).toBeInTheDocument();
    expect(screen.getByText("No attendance activity has been submitted today")).toBeInTheDocument();
    const pulse = screen.getByRole("region", { name: "Institutional attendance" });
    expect(pulse).toHaveTextContent("Present —");
    expect(pulse).toHaveTextContent("Late —");
    expect(pulse).toHaveTextContent("Absent —");
  });

  it("uses a compact single-period summary instead of a chart for one month", async () => {
    render(<SchoolDashboard accessToken="token" academicYearId="year-1" role="principal" />);
    expect(await screen.findByText("Recorded in November 2026")).toBeInTheDocument();
    expect(screen.getByText("A trend will appear as more months are recorded.")).toBeInTheDocument();
    expect(screen.queryByRole("img", { name: "Monthly attendance record trend" })).not.toBeInTheDocument();
  });

  it("places the leadership decision queue before academic and attendance panels", async () => {
    apiRequest.mockImplementation((path) => path === "/examinations/publish-approvals"
      ? Promise.resolve({ success: true, data: [{ _id: "approval-1", examinationName: "Term 2", requestedBy: { firstName: "School", lastName: "Admin" }, createdAt: "2026-11-10T08:00:00.000Z" }] })
      : Promise.resolve({ success: true, data: report }));
    const { container } = render(<SchoolDashboard accessToken="token" academicYearId="year-1" role="principal" />);
    expect(await screen.findByText("Term 2")).toBeInTheDocument();
    const panels = [...container.querySelectorAll(".school-dashboard-panels--leadership > article")];
    expect(panels[0]).toHaveClass("school-dashboard-panel--decisions");
  });


  it("renders cross-collection leadership insights and explains the attendance risk method", async () => {
    apiRequest.mockImplementation((path) => path === "/examinations/publish-approvals"
      ? Promise.resolve({ success: true, data: [] })
      : Promise.resolve({ success: true, data: {
          ...report,
          analytics: {
            performanceTrend: [{ examinationId: "exam-a", examination: "Term 1", averagePercentage: 76.5, passRate: 82, students: 100 }],
            feeTrend: [{ month: "2026-11", collected: 45000, reversed: 1000, net: 44000, paymentCount: 12 }],
            enrollmentTrend: [{ month: "2026-11", newEnrollments: 8 }],
            attendanceRisk: { windowDays: 30, minimumRecordedDays: 5, thresholdPercentage: 75, studentsAssessed: 100, studentsBelowThreshold: 12, cohortRiskPercentage: 12 },
            riskMethodology: "Descriptive cohort indicator; not a calibrated probability.",
          },
        }}));
    render(<SchoolDashboard accessToken="token" academicYearId="year-1" role="principal" />);
    expect(await screen.findByRole("region", { name: "Institutional analytics and early warning indicators" })).toBeInTheDocument();
    expect(screen.getByText("Academic progress")).toBeInTheDocument();
    expect(screen.getByText("Fee collection trend")).toBeInTheDocument();
    expect(screen.getByText("Enrollment momentum")).toBeInTheDocument();
    expect(screen.getByText("12%")).toBeInTheDocument();
    expect(screen.getByText("Descriptive cohort indicator; not a calibrated probability.")).toBeInTheDocument();
  });

});
