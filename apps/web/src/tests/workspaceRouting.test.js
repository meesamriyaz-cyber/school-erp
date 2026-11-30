import { describe, expect, it } from "vitest";
import {
  getAuthenticatedWorkspacePath,
  getWorkspaceRoute,
  PLATFORM_ADMIN_PATH,
  SCHOOL_WORKSPACE_PATH,
} from "../lib/workspaceRouting.js";

describe("workspace routing", () => {
  it("recognizes the school route including a trailing slash", () => {
    expect(getWorkspaceRoute("/")).toBe("school");
    expect(getWorkspaceRoute("////")).toBe("school");
  });

  it("recognizes the dedicated Platform Admin route", () => {
    expect(getWorkspaceRoute(PLATFORM_ADMIN_PATH)).toBe("platform");
    expect(getWorkspaceRoute("/platform-admin/")).toBe("platform");
  });

  it("rejects unknown paths instead of treating them as a workspace", () => {
    expect(getWorkspaceRoute("/unknown")).toBe("not-found");
    expect(getWorkspaceRoute("/platform-admin/settings")).toBe("not-found");
  });

  it("maps authenticated roles to their only permitted workspace route", () => {
    expect(getAuthenticatedWorkspacePath("platform_admin")).toBe(PLATFORM_ADMIN_PATH);
    expect(getAuthenticatedWorkspacePath("school_admin")).toBe(SCHOOL_WORKSPACE_PATH);
    expect(getAuthenticatedWorkspacePath("principal")).toBe(SCHOOL_WORKSPACE_PATH);
    expect(getAuthenticatedWorkspacePath("teacher")).toBe(SCHOOL_WORKSPACE_PATH);
    expect(getAuthenticatedWorkspacePath("student")).toBe(SCHOOL_WORKSPACE_PATH);
    expect(getAuthenticatedWorkspacePath("parent")).toBe(SCHOOL_WORKSPACE_PATH);
  });
});
