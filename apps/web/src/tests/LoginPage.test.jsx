import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import LoginPage from "../components/LoginPage.jsx";
import { useAuth } from "../context/authContext.js";
import { apiRequest } from "../lib/api.js";

vi.mock("../context/authContext.js", () => ({ useAuth: vi.fn() }));
vi.mock("../lib/api.js", () => ({ apiRequest: vi.fn() }));

describe("LoginPage", () => {
  const login = vi.fn();
  const schoolSlug = "green-valley-school";

  beforeEach(() => {
    vi.clearAllMocks();
    apiRequest.mockResolvedValue({
      success: true,
      data: {
        school: {
          name: "Green Valley School",
          slug: schoolSlug,
          branding: {
            logoUrl: null,
            primaryColor: "#123456",
            secondaryColor: null,
            tagline: "Learning together",
          },
        },
      },
    });
    useAuth.mockReturnValue({ login });
  });

  it("keeps platform access separate and does not request a school identity", () => {
    const { container } = render(<LoginPage workspaceMode="platform" />);
    expect(screen.queryByLabelText("School URL")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Access platform control" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Platform administrator sign in" })).toBeInTheDocument();
    expect(container.querySelector(".auth-card--platform")).toBeInTheDocument();
    expect(screen.getByText(/CuttingEdge/)).toBeInTheDocument();
    expect(apiRequest).not.toHaveBeenCalled();
  });

  it("loads the school identity from the URL slug and displays its branding", async () => {
    render(<LoginPage tenantSlug={schoolSlug} />);
    expect(await screen.findByText("Green Valley School")).toBeInTheDocument();
    expect(screen.getByText("Learning together")).toBeInTheDocument();
    expect(apiRequest).toHaveBeenCalledWith(
      `/school/identity/${schoolSlug}`,
      expect.objectContaining({ signal: expect.any(AbortSignal) }),
    );
    expect(screen.queryByLabelText("School ID")).not.toBeInTheDocument();
  });

  it("calls login with the URL slug and entered credentials", async () => {
    const user = userEvent.setup();
    login.mockResolvedValueOnce(undefined);
    render(<LoginPage tenantSlug={schoolSlug} />);
    await screen.findByText("Green Valley School");
    await user.type(screen.getByLabelText("Email address"), "admin@school.com");
    await user.type(screen.getByLabelText("Password"), "SecurePass123!");
    await user.click(screen.getByRole("button", { name: "Sign in to school" }));

    await waitFor(() => {
      expect(login).toHaveBeenCalledWith({
        tenantSlug: schoolSlug,
        email: "admin@school.com",
        password: "SecurePass123!",
        workspace: "school",
      });
    });
  });

  it("allows platform administrators to sign in without a tenant slug", async () => {
    const user = userEvent.setup();
    login.mockResolvedValueOnce(undefined);
    render(<LoginPage workspaceMode="platform" />);
    await user.type(screen.getByLabelText("Email address"), "platform@example.com");
    await user.type(screen.getByLabelText("Password"), "SecurePass123!");
    await user.click(screen.getByRole("button", { name: "Access platform control" }));

    await waitFor(() => {
      expect(login).toHaveBeenCalledWith({
        tenantSlug: "",
        email: "platform@example.com",
        password: "SecurePass123!",
        workspace: "platform",
      });
    });
  });

  it("does not allow sign-in for an unknown school slug", async () => {
    apiRequest.mockRejectedValueOnce(new Error("School not found"));
    render(<LoginPage tenantSlug="unknown-school" />);
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "This school URL is invalid or the school is not currently active.",
    );
    expect(screen.getByRole("button", { name: "Sign in to school" })).toBeDisabled();
  });

  it("displays an error when login fails", async () => {
    const user = userEvent.setup();
    login.mockRejectedValueOnce(new Error("Invalid school ID or credentials."));
    render(<LoginPage tenantSlug={schoolSlug} />);
    await screen.findByText("Green Valley School");
    await user.type(screen.getByLabelText("Email address"), "admin@school.com");
    await user.type(screen.getByLabelText("Password"), "WrongPassword123!");
    await user.click(screen.getByRole("button", { name: "Sign in to school" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Invalid school ID or credentials.");
  });

  it("disables the submit button while login is pending", async () => {
    const user = userEvent.setup();
    let resolveLogin;
    login.mockImplementationOnce(() => new Promise((resolve) => { resolveLogin = resolve; }));
    render(<LoginPage tenantSlug={schoolSlug} />);
    await screen.findByText("Green Valley School");
    await user.type(screen.getByLabelText("Email address"), "admin@school.com");
    await user.type(screen.getByLabelText("Password"), "SecurePass123!");
    await user.click(screen.getByRole("button", { name: "Sign in to school" }));
    expect(await screen.findByRole("button", { name: /Signing in/ })).toBeDisabled();
    resolveLogin();
  });

  it("displays a fallback error when the login error has no message", async () => {
    const user = userEvent.setup();
    login.mockRejectedValueOnce({});
    render(<LoginPage tenantSlug={schoolSlug} />);
    await screen.findByText("Green Valley School");
    await user.type(screen.getByLabelText("Email address"), "admin@school.com");
    await user.type(screen.getByLabelText("Password"), "SecurePass123!");
    await user.click(screen.getByRole("button", { name: "Sign in to school" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Unable to sign in. Please try again.");
  });
});
