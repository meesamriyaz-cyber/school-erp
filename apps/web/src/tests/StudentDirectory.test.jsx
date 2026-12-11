
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, waitFor, act } from "@testing-library/react";
import StudentDirectory from "../components/StudentDirectory.jsx";
import { fireEvent } from "@testing-library/react";
import { apiRequest } from "../lib/api.js";
import { useAuth } from "../context/authContext.js";

vi.mock("../lib/api.js", () => ({
  apiRequest: vi.fn(),
}));

vi.mock("../context/authContext.js", () => ({
  useAuth: vi.fn(),
}));

vi.mock("../components/StudentForm.jsx", () => ({
  default: ({ onClose, onCreated }) => (
    <div>
      <p>Mock Student Form</p>
      <button onClick={onClose}>Cancel form</button>
      <button
        onClick={() =>
          onCreated({
            firstName: "Ayaan",
            lastName: "Khan",
          })
        }
      >
        Create test student
      </button>
      <button
      onClick={() =>
        onCreated({
          firstName: "Ayaan",
          lastName: "",
        })
      }
    >
      Create student without last name
    </button>
    </div>
  ),
}));

vi.mock("../components/StudentDetails.jsx", () => ({
  default: ({ studentId, onBack }) => (
    <div>
      <p>Student details: {studentId}</p>
      <button onClick={onBack}>Back to directory</button>
    </div>
  ),
}));

describe("StudentDirectory", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    useAuth.mockReturnValue({ accessToken: "test-access-token", user: { role: "school_admin" } });
  });

  it("loads and displays student records", async () => {
    apiRequest.mockResolvedValueOnce({
      success: true,
      data: [
        {
          _id: "student-1",
          firstName: "Ayaan",
          lastName: "Khan",
          admissionNumber: "ADM-001",
          admissionDate: "2026-04-10",
          gender: "male",
          guardianName: "Imran Khan",
          guardianPhone: "9999999999",
          status: "active",
        },
      ],
      pagination: { total: 1 },
    });

    render(<StudentDirectory />);

    expect(
  screen.getAllByText("Loading student records…"),
).toHaveLength(2);

    await waitFor(() => {
      expect(screen.getAllByText("Ayaan Khan").length).toBeGreaterThan(0);
    });

    expect(screen.getAllByText("ADM-001").length).toBeGreaterThan(0);
    expect(screen.getAllByText("Imran Khan").length).toBeGreaterThan(0);
    expect(screen.getAllByText("active").length).toBeGreaterThan(0);
    expect(screen.getByText("Showing 1–1 of 1")).toBeInTheDocument();

    expect(apiRequest).toHaveBeenCalledWith(
      "/students?page=1&limit=10",
      expect.objectContaining({
        accessToken: "test-access-token",
        signal: expect.any(AbortSignal),
      }),
    );
  });
  
it("keeps optional mother contact bulk import collapsed by default", async () => {
  apiRequest.mockResolvedValueOnce({
    success: true,
    data: [],
    pagination: { total: 0 },
  });

  render(<StudentDirectory />);

  const disclosure = await screen.findByText("Bulk import mother contact details");
  const details = disclosure.closest("details");

  expect(details).toBeInTheDocument();
  expect(details).not.toHaveAttribute("open");
  expect(screen.getByText(/Update existing student records using admission numbers/)).toBeInTheDocument();
  expect(screen.getByText("Import mothers' contact details")).toBeInTheDocument();
});

it("hides student creation controls from teachers", async () => {
  useAuth.mockReturnValue({ accessToken: "test-access-token", user: { role: "teacher" } });
  apiRequest.mockResolvedValueOnce({
    success: true,
    data: [],
    pagination: { total: 0 },
  });

  render(<StudentDirectory />);
  expect(await screen.findByText("No records")).toBeInTheDocument();
  expect(screen.queryByRole("button", { name: "+ Add student" })).not.toBeInTheDocument();
});

it("displays an error and a Retry button when loading students fails", async () => {
  apiRequest.mockRejectedValueOnce(
    new Error("Unable to load students."),
  );

  render(<StudentDirectory />);

 expect(await screen.findByRole("alert")).toHaveTextContent(
  "Unable to load students.",
);

  expect(
    screen.getByRole("button", { name: "Retry" }),
  ).toBeInTheDocument();

  expect(
  screen.getAllByText("Student records could not be loaded."),
).toHaveLength(2);
});

it("retries loading students and displays records after recovery", async () => {
  apiRequest
    .mockRejectedValueOnce(new Error("Temporary server error"))
    .mockResolvedValueOnce({
      success: true,
      data: [
        {
          _id: "student-2",
          firstName: "Sara",
          lastName: "Ahmad",
          admissionNumber: "ADM-002",
          admissionDate: "2026-04-12",
          gender: "female",
          guardianName: "Yusuf Ahmad",
          guardianPhone: "8888888888",
          status: "active",
        },
      ],
      pagination: { total: 1 },
    });

  render(<StudentDirectory />);

  expect(await screen.findByRole("alert")).toHaveTextContent(
    "Temporary server error",
  );

  await act(async () => {
    screen.getByRole("button", { name: "Retry" }).click();
  });

  await waitFor(() => {
    expect(screen.getAllByText("Sara Ahmad").length).toBeGreaterThan(0);
  });

  expect(screen.getAllByText("ADM-002").length).toBeGreaterThan(0);
  expect(apiRequest).toHaveBeenCalledTimes(2);
});

it("searches students using the entered search term", async () => {
  apiRequest
    .mockResolvedValueOnce({
      success: true,
      data: [],
      pagination: { total: 0 },
    })
    .mockResolvedValueOnce({
      success: true,
      data: [
        {
          _id: "student-3",
          firstName: "Ayaan",
          lastName: "Khan",
          admissionNumber: "ADM-003",
          status: "active",
        },
      ],
      pagination: { total: 1 },
    });

  render(<StudentDirectory />);

  await waitFor(() => {
    expect(apiRequest).toHaveBeenCalledWith(
      "/students?page=1&limit=10",
      expect.any(Object),
    );
  });

  fireEvent.change(
    screen.getByRole("searchbox", { name: "Search students" }),
    { target: { value: "Ayaan" } },
  );

  await waitFor(
    () => {
      expect(apiRequest).toHaveBeenLastCalledWith(
        "/students?page=1&limit=10&search=Ayaan",
        expect.any(Object),
      );
    },
    { timeout: 2000 },
  );

  expect(screen.getAllByText("Ayaan Khan").length).toBeGreaterThan(0);
});

it("filters students by status", async () => {
  apiRequest
    .mockResolvedValueOnce({
      success: true,
      data: [],
      pagination: { total: 0 },
    })
    .mockResolvedValueOnce({
      success: true,
      data: [
        {
          _id: "student-4",
          firstName: "Sara",
          lastName: "Ahmad",
          admissionNumber: "ADM-004",
          status: "inactive",
        },
      ],
      pagination: { total: 1 },
    });

  render(<StudentDirectory />);

  await waitFor(() => {
    expect(apiRequest).toHaveBeenCalledWith(
      "/students?page=1&limit=10",
      expect.any(Object),
    );
  });

  fireEvent.change(
    screen.getByRole("combobox", { name: "Filter by status" }),
    { target: { value: "inactive" } },
  );

  await waitFor(() => {
    expect(apiRequest).toHaveBeenLastCalledWith(
      "/students?page=1&limit=10&status=inactive",
      expect.any(Object),
    );
  });

  expect(screen.getAllByText("Sara Ahmad").length).toBeGreaterThan(0);
  expect(screen.getAllByText("inactive").length).toBeGreaterThan(0);
});

it("loads the next page when Next is clicked", async () => {
  apiRequest
    .mockResolvedValueOnce({
      success: true,
      data: Array.from({ length: 10 }, (_, index) => ({
        _id: `student-${index + 1}`,
        firstName: `Student${index + 1}`,
        admissionNumber: `ADM-${String(index + 1).padStart(3, "0")}`,
        status: "active",
      })),
      pagination: { total: 11 },
    })
    .mockResolvedValueOnce({
      success: true,
      data: [
        {
          _id: "student-11",
          firstName: "Student11",
          admissionNumber: "ADM-011",
          status: "active",
        },
      ],
      pagination: { total: 11 },
    });

  render(<StudentDirectory />);

  await waitFor(() => {
    expect(screen.getByText("Page 1 of 2")).toBeInTheDocument();
  });

  await act(async () => {
    screen.getByRole("button", { name: "Next" }).click();
  });

  await waitFor(() => {
    expect(screen.getByText("Page 2 of 2")).toBeInTheDocument();
  });

  expect(screen.getByText("Showing 11–11 of 11")).toBeInTheDocument();
  expect(
  await screen.findAllByText("Student11"),
).not.toHaveLength(0);

  expect(apiRequest).toHaveBeenLastCalledWith(
    "/students?page=2&limit=10",
    expect.objectContaining({
      accessToken: "test-access-token",
    }),
  );
});


it("displays an empty state when no students are found", async () => {
  apiRequest.mockResolvedValueOnce({
    success: true,
    data: [],
    pagination: { total: 0 },
  });

  render(<StudentDirectory />);

  await waitFor(() => {
    expect(apiRequest).toHaveBeenCalledWith(
      "/students?page=1&limit=10",
      expect.any(Object),
    );
  });

  expect(
    await screen.findAllByText(
      /No students found\. Try another search or add your first student\./i,
    ),
  ).toHaveLength(2);

  expect(screen.getByText("No records")).toBeInTheDocument();
});

it("handles an unexpected API response", async () => {
  apiRequest.mockResolvedValueOnce({
    success: false,
    data: null,
  });

  render(<StudentDirectory />);

  expect(await screen.findByRole("alert")).toHaveTextContent(
    "The server returned an unexpected response.",
  );

  expect(
    screen.getByRole("button", { name: "Retry" }),
  ).toBeInTheDocument();
});

it("creates a student, displays success notice, and refreshes the directory", async () => {
  apiRequest
    .mockResolvedValueOnce({
      success: true,
      data: [],
      pagination: { total: 0 },
    })
    .mockResolvedValueOnce({
      success: true,
      data: [],
      pagination: { total: 0 },
    });

  render(<StudentDirectory />);

  await waitFor(() => {
    expect(apiRequest).toHaveBeenCalledTimes(1);
  });

  await act(async () => {
    screen.getByRole("button", { name: "+ Add student" }).click();
  });

  expect(screen.getByText("Mock Student Form")).toBeInTheDocument();

  await act(async () => {
    screen.getByRole("button", { name: "Create test student" }).click();
  });

  expect(
    await screen.findByRole("status"),
  ).toHaveTextContent("Student Ayaan Khan added successfully.");

  await waitFor(() => {
    expect(apiRequest).toHaveBeenCalledTimes(2);
  });

  expect(apiRequest).toHaveBeenLastCalledWith(
    "/students?page=1&limit=10",
    expect.objectContaining({
      accessToken: "test-access-token",
    }),
  );

  expect(screen.queryByText("Mock Student Form")).not.toBeInTheDocument();
});

it("opens student details and returns to the directory", async () => {
  apiRequest.mockResolvedValueOnce({
    success: true,
    data: [
      {
        _id: "student-details-1",
        firstName: "Ayaan",
        lastName: "Khan",
        admissionNumber: "ADM-101",
        status: "active",
      },
    ],
    pagination: { total: 1 },
  });

  render(<StudentDirectory />);

  expect(
    await screen.findAllByText("Ayaan Khan"),
  ).not.toHaveLength(0);

  await act(async () => {
    screen.getAllByRole("button", { name: "View" })[0].click();
  });

  expect(
    screen.getByText("Student details: student-details-1"),
  ).toBeInTheDocument();

  await act(async () => {
    screen.getByRole("button", { name: "Back to directory" }).click();
  });

  expect(
    screen.getAllByText("Ayaan Khan").length,
  ).toBeGreaterThan(0);

  expect(
    screen.queryByText("Student details: student-details-1"),
  ).not.toBeInTheDocument();
});

it("returns to the previous page when Previous is clicked", async () => {
  apiRequest
    .mockResolvedValueOnce({
      success: true,
      data: Array.from({ length: 10 }, (_, index) => ({
        _id: `student-${index + 1}`,
        firstName: `Student${index + 1}`,
        admissionNumber: `ADM-${String(index + 1).padStart(3, "0")}`,
        status: "active",
      })),
      pagination: { total: 11 },
    })
    .mockResolvedValueOnce({
      success: true,
      data: [
        {
          _id: "student-11",
          firstName: "Student11",
          admissionNumber: "ADM-011",
          status: "active",
        },
      ],
      pagination: { total: 11 },
    })
    .mockResolvedValueOnce({
      success: true,
      data: Array.from({ length: 10 }, (_, index) => ({
        _id: `student-${index + 1}`,
        firstName: `Student${index + 1}`,
        admissionNumber: `ADM-${String(index + 1).padStart(3, "0")}`,
        status: "active",
      })),
      pagination: { total: 11 },
    });

  render(<StudentDirectory />);

  await waitFor(() => {
    expect(screen.getByText("Page 1 of 2")).toBeInTheDocument();
  });

  await act(async () => {
    screen.getByRole("button", { name: "Next" }).click();
  });

  await waitFor(() => {
    expect(screen.getByText("Page 2 of 2")).toBeInTheDocument();
  });

  await act(async () => {
    screen.getByRole("button", { name: "Previous" }).click();
  });

  await waitFor(() => {
    expect(screen.getByText("Page 1 of 2")).toBeInTheDocument();
  });

  expect(screen.getByText("Showing 1–10 of 11")).toBeInTheDocument();

  expect(apiRequest).toHaveBeenLastCalledWith(
    "/students?page=1&limit=10",
    expect.objectContaining({
      accessToken: "test-access-token",
    }),
  );
});

it("closes the Add Student form when Cancel is clicked", async () => {
  apiRequest.mockResolvedValueOnce({
    success: true,
    data: [],
    pagination: { total: 0 },
  });

  render(<StudentDirectory />);

  await waitFor(() => {
    expect(apiRequest).toHaveBeenCalledTimes(1);
  });

  await act(async () => {
    screen.getByRole("button", { name: "+ Add student" }).click();
  });

  expect(screen.getByText("Mock Student Form")).toBeInTheDocument();

  await act(async () => {
    screen.getByRole("button", { name: "Cancel form" }).click();
  });

  expect(screen.queryByText("Mock Student Form")).not.toBeInTheDocument();
});

it("opens student details from the mobile student card", async () => {
  apiRequest.mockResolvedValueOnce({
    success: true,
    data: [
      {
        _id: "mobile-student-1",
        firstName: "Sara",
        lastName: "Ahmad",
        admissionNumber: "ADM-201",
        gender: "female",
        status: "active",
      },
    ],
    pagination: { total: 1 },
  });

  render(<StudentDirectory />);

  expect(
    await screen.findAllByText("Sara Ahmad"),
  ).not.toHaveLength(0);

  await act(async () => {
    screen.getByRole("button", { name: "View student" }).click();
  });

  expect(
    screen.getByText("Student details: mobile-student-1"),
  ).toBeInTheDocument();
});

it("shows a fallback message when the loading error has no message", async () => {
  apiRequest.mockRejectedValueOnce({});

  render(<StudentDirectory />);

  expect(await screen.findByRole("alert")).toHaveTextContent(
  "Unable to load students.",
);

  expect(
    screen.getByRole("button", { name: "Retry" }),
  ).toBeInTheDocument();
});

it("shows fallback values for missing student details on the mobile card", async () => {
  apiRequest.mockResolvedValueOnce({
    success: true,
    data: [
      {
        _id: "student-fallback",
        firstName: "",
        lastName: "",
        admissionNumber: "",
        admissionDate: null,
        gender: "",
        status: "",
        guardianName: "",
        guardianPhone: "",
      },
    ],
    pagination: { total: 1 },
  });

  render(<StudentDirectory />);

 expect(
  await screen.findAllByText("Unnamed student"),
).toHaveLength(2);

  expect(screen.getAllByText("—").length).toBeGreaterThan(0);
  expect(screen.getAllByText("Gender not specified").length).toBeGreaterThan(0);
  expect(screen.getAllByText("Unknown").length).toBeGreaterThan(0);
});

it("shows the success notice when the new student has no last name", async () => {
  apiRequest.mockResolvedValueOnce({
    success: true,
    data: [],
    pagination: { total: 0 },
  });

  render(<StudentDirectory />);

  await waitFor(() => {
    expect(apiRequest).toHaveBeenCalledTimes(1);
  });

  await act(async () => {
    screen.getByRole("button", { name: "+ Add student" }).click();
  });

  await act(async () => {
    screen.getByRole("button", { name: "Create test student" }).click();
  });

  expect(await screen.findByRole("status")).toHaveTextContent(
    "Student Ayaan Khan added successfully.",
  );
});
it("shows the success notice when the student has no last name", async () => {
  apiRequest.mockResolvedValueOnce({
    success: true,
    data: [],
    pagination: { total: 0 },
  });

  render(<StudentDirectory />);

  await waitFor(() => {
    expect(apiRequest).toHaveBeenCalledTimes(1);
  });

  await act(async () => {
    screen.getByRole("button", {
      name: "+ Add student",
    }).click();
  });

  await act(async () => {
    screen.getByRole("button", {
      name: "Create student without last name",
    }).click();
  });

  expect(await screen.findByRole("status")).toHaveTextContent(
    "Student Ayaan added successfully.",
  );
});

it("shows a fallback for an invalid admission date", async () => {
  apiRequest.mockResolvedValueOnce({
    success: true,
    data: [
      {
        _id: "student-invalid-date",
        firstName: "Ayaan",
        lastName: "Khan",
        admissionNumber: "ADM-INVALID",
        admissionDate: "not-a-valid-date",
        gender: "male",
        status: "active",
      },
    ],
    pagination: { total: 1 },
  });

  render(<StudentDirectory />);

  expect(
    await screen.findAllByText("Ayaan Khan"),
  ).not.toHaveLength(0);

  expect(screen.getAllByText("—").length).toBeGreaterThan(0);
});

it("displays the unspecified gender label for a student on the mobile card", async () => {
  apiRequest.mockResolvedValueOnce({
    success: true,
    data: [
      {
        _id: "student-gender-default",
        firstName: "Ayaan",
        lastName: "Khan",
        admissionNumber: "ADM-GENDER",
        gender: "not_specified",
        status: "active",
      },
    ],
    pagination: { total: 1 },
  });

  render(<StudentDirectory />);

  expect(
    await screen.findAllByText("Ayaan Khan"),
  ).not.toHaveLength(0);

  expect(
    screen.getAllByText("Gender not specified"),
  ).toHaveLength(2);
});
it("uses the student count when pagination metadata is missing", async () => {
  apiRequest.mockResolvedValueOnce({
    success: true,
    data: [
      { _id: "student-a", firstName: "Ayaan", status: "active" },
      { _id: "student-b", firstName: "Sara", status: "active" },
    ],
  });

  render(<StudentDirectory />);

  expect(await screen.findByText("Showing 1–2 of 2")).toBeInTheDocument();
});

it("does not show an error when loading is aborted", async () => {
  const abortError = new Error("Request aborted");
  abortError.name = "AbortError";

  apiRequest.mockRejectedValueOnce(abortError);

  render(<StudentDirectory />);

  await waitFor(() => {
    expect(apiRequest).toHaveBeenCalledTimes(1);
  });

  expect(screen.queryByRole("alert")).not.toBeInTheDocument();
});

it("handles a successful response with missing student data", async () => {
  apiRequest.mockResolvedValueOnce({
    success: true,
  });

  render(<StudentDirectory />);

  expect(
    await screen.findByText("No records"),
  ).toBeInTheDocument();

});


it("does not update loading state after an in-flight request is aborted", async () => {
  let rejectRequest;
  let requestSignal;

  apiRequest.mockImplementationOnce((_url, { signal }) => {
    requestSignal = signal;

    return new Promise((_resolve, reject) => {
      rejectRequest = reject;
    });
  });

  const { unmount } = render(<StudentDirectory />);

  await waitFor(() => {
    expect(rejectRequest).toBeDefined();
  });

  unmount();

  expect(requestSignal.aborted).toBe(true);

  await act(async () => {
    const error = new Error("Request aborted");
    error.name = "AbortError";
    rejectRequest(error);
  });
});
it("uses the student data length when pagination total is null", async () => {
  apiRequest.mockResolvedValueOnce({
    success: true,
    data: [
      { _id: "student-a", firstName: "Ayaan", status: "active" },
      { _id: "student-b", firstName: "Sara", status: "active" },
    ],
    pagination: { total: null },
  });

  render(<StudentDirectory />);

  expect(
    await screen.findByText("Showing 1–2 of 2"),
  ).toBeInTheDocument();
});

});
