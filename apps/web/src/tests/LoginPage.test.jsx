
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import LoginPage from "../components/LoginPage.jsx";
import { useAuth } from "../context/authContext.js";

vi.mock("../context/authContext.js", () => ({
  useAuth: vi.fn(),
}));

describe("LoginPage", () => {
  const login = vi.fn();

  beforeEach(() => {
    vi.clearAllMocks();
    useAuth.mockReturnValue({ login });
  });

  it("renders the school ID, email, password, and sign-in button", () => {
    render(<LoginPage />);

    expect(screen.getByLabelText("School ID")).toBeInTheDocument();
    expect(screen.getByLabelText("Email address")).toBeInTheDocument();
    expect(screen.getByLabelText("Password")).toBeInTheDocument();
    expect(screen.queryByRole("group", { name: "Choose workspace" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Platform Admin" })).not.toBeInTheDocument();

    expect(
      screen.getByRole("button", { name: "Sign in to school workspace" }),
    ).toBeInTheDocument();
  });

  it("renders a separate platform-only login when hosted on the platform entry point", () => {
    render(<LoginPage workspace="platform" />);
    expect(screen.queryByLabelText("School ID")).not.toBeInTheDocument();
    expect(screen.getByText(/CUTTINGEDGE ENTERPRISES/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Sign in to Platform Administration" })).toBeInTheDocument();
    expect(screen.queryByRole("group", { name: "Choose workspace" })).not.toBeInTheDocument();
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
      screen.getByRole("button", { name: "Sign in to school workspace" }),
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
