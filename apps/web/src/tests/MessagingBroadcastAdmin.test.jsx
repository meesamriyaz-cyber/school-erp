import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";

const mocks = vi.hoisted(() => ({ apiRequest: vi.fn() }));
vi.mock("../lib/api.js", () => ({ apiRequest: mocks.apiRequest }));
vi.mock("../context/authContext.js", () => ({ useAuth: () => ({ accessToken: "admin-token" }) }));

import MessagingBroadcastAdmin from "../components/MessagingBroadcastAdmin.jsx";

describe("MessagingBroadcastAdmin", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.apiRequest.mockResolvedValue({ success: true, data: [] });
  });

  it("previews the school audience and creates a broadcast draft", async () => {
    mocks.apiRequest.mockImplementation((path, options = {}) => {
      if (path === "/broadcasts" && options.method === "POST") return Promise.resolve({ success: true, data: { _id: "broadcast-1" } });
      if (path === "/broadcasts/audience-preview") return Promise.resolve({ success: true, data: { total: 12, byRole: { student: 8, parent: 4 } } });
      return Promise.resolve({ success: true, data: [] });
    });
    render(<MessagingBroadcastAdmin />);
    fireEvent.change(await screen.findByPlaceholderText("Announcement title"), { target: { value: "School closure" } });
    fireEvent.change(screen.getByPlaceholderText("Write the announcement…"), { target: { value: "School will remain closed tomorrow." } });
    fireEvent.click(screen.getByRole("button", { name: "Preview audience" }));
    expect(await screen.findByText(/Audience preview: 12 recipients/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Create draft" }));
    await waitFor(() => expect(mocks.apiRequest).toHaveBeenCalledWith("/broadcasts", expect.objectContaining({
      method: "POST", accessToken: "admin-token",
      body: {
        title: "School closure",
        body: "School will remain closed tomorrow.",
        audience: { scope: "school", roles: ["student", "parent"] },
      },
    })));
  });
});
