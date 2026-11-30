
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import LoginPage from "../components/LoginPage.jsx";
import { useAuth } from "../context/authContext.js";
import { apiRequest } from "../lib/api.js";

vi.mock("../context/authContext.js", () => ({
  useAuth: vi.fn(),
}));

vi.mock("../lib/api.js", () => ({ apiRequest: vi.fn() }));

describe("LoginPage", () => {
  it("locks the login form to Platform Admin when opened on its dedicated route", () => {
    const { container } = render(<LoginPage workspaceMode="platform" />);

    expect(screen.queryByLabelText("School ID")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Access platform control" })).toBeInTheDocument();
    expect(container.querySelector(".auth-card--platform")).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Administrator sign in" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Platform Admin" })).toHaveAttribute("aria-pressed", "true");
  });

  it("notifies the router when the user changes workspace", async () => {
    const user = userEvent.setup();
    const onWorkspaceChange = vi.fn();
    render(<LoginPage onWorkspaceChange={onWorkspaceChange} />);

    await user.click(screen.getByRole("button", { name: "Platform Admin" }));

    expect(onWorkspaceChange).toHaveBeenCalledWith("platform");
    expect(screen.getByRole("heading", { name: "Administrator sign in" })).toBeInTheDocument();
  });


  const login = vi.fn();

  beforeEach(() => {
    vi.clearAllMocks();
    apiRequest.mockResolvedValue({ success: true, data: { school: { name: "Green Valley School", branding: { logoUrl: null, primaryColor: "#123456", secondaryColor: null, tagline: "Learning together" } } } });
    useAuth.mockReturnValue({ login });
  });

  it("renders the school ID, email, password, and sign-in button", () => {
    render(<LoginPage />);

    expect(screen.getByLabelText("School ID")).toBeInTheDocument();
    expect(screen.getByLabelText("Email address")).toBeInTheDocument();
    expect(screen.getByLabelText("Password")).toBeInTheDocument();

    expect(screen.getByRole("button", { name: "Sign in to school" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Welcome to your school" })).toBeInTheDocument();
  });


  it("loads and displays the tenant identity and tagline for a valid school ID", async () => {
    const user = userEvent.setup();
    render(<LoginPage />);

    await user.type(screen.getByLabelText("School ID"), "green-valley-school");

    expect(await screen.findByText("Green Valley School")).toBeInTheDocument();
    expect(screen.getByText("Learning together")).toBeInTheDocument();
    await waitFor(() => {
      expect(apiRequest).toHaveBeenCalledWith(
        "/school/identity/green-valley-school",
        expect.objectContaining({ signal: expect.any(AbortSignal) }),
      );
    });
  });

  it("calls login with the entered credentials", async () => {
    const user = userEvent.setup();
    login.mockResolvedValueOnce(undefined);

    render(<LoginPage />);

    await user.type(screen.getByLabelText("School ID"), "green-valley-school");
    await user.type(
      screen.getByLabelText("Email address"),
      "admin@school.com",
    );
    await user.type(screen.getByLabelText("Password"), "SecurePass123!");

    await user.click(
      screen.getByRole("button", { name: "Sign in to school" }),
    );

    await waitFor(() => {
      expect(login).toHaveBeenCalledWith({
        tenantSlug: "green-valley-school",
        email: "admin@school.com",
        password: "SecurePass123!",
        workspace: "school",
      });
    });
  });


  it("allows platform administrators to sign in without a School ID", async () => {
    const user = userEvent.setup();
    login.mockResolvedValueOnce(undefined);

    render(<LoginPage />);

    await user.click(screen.getByRole("button", { name: "Platform Admin" }));

    expect(screen.queryByLabelText("School ID")).not.toBeInTheDocument();

    await user.type(
      screen.getByLabelText("Email address"),
      "platform@example.com",
    );
    await user.type(screen.getByLabelText("Password"), "SecurePass123!");

    await user.click(
      screen.getByRole("button", { name: "Access platform control" }),
    );

    await waitFor(() => {
      expect(login).toHaveBeenCalledWith({
        tenantSlug: "",
        email: "platform@example.com",
        password: "SecurePass123!",
        workspace: "platform",
      });
    });
  });

  it("displays an error when login fails", async () => {
    const user = userEvent.setup();
    login.mockRejectedValueOnce(new Error("Invalid school ID or credentials."));

    render(<LoginPage />);

    await user.type(screen.getByLabelText("School ID"), "green-valley-school");
    await user.type(
      screen.getByLabelText("Email address"),
      "admin@school.com",
    );
    await user.type(screen.getByLabelText("Password"), "WrongPassword123!");

    await user.click(
      screen.getByRole("button", { name: "Sign in to school workspace" }),
    );

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Invalid school ID or credentials.",
    );
  });

  it("disables the submit button while login is pending", async () => {
    const user = userEvent.setup();

    let resolveLogin;
    login.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          resolveLogin = resolve;
        }),
    );

    render(<LoginPage />);

    await user.type(screen.getByLabelText("School ID"), "green-valley-school");
    await user.type(
      screen.getByLabelText("Email address"),
      "admin@school.com",
    );
    await user.type(screen.getByLabelText("Password"), "SecurePass123!");

    await user.click(
      screen.getByRole("button", { name: "Sign in to school workspace" }),
    );

    expect(
      await screen.findByRole("button", { name: /Signing in/ }),
    ).toBeDisabled();

    resolveLogin();
  });
  
it("displays a fallback error when the login error has no message", async () => {
  const user = userEvent.setup();

  login.mockRejectedValueOnce({});

  render(<LoginPage />);

  await user.type(
    screen.getByLabelText("School ID"),
    "green-valley-school",
  );
  await user.type(
    screen.getByLabelText("Email address"),
    "admin@school.com",
  );
  await user.type(
    screen.getByLabelText("Password"),
    "SecurePass123!",
  );

  await user.click(
    screen.getByRole("button", { name: "Sign in to school workspace" }),
  );

  expect(await screen.findByRole("alert")).toHaveTextContent(
    "Unable to sign in. Please try again.",
  );
});

});
