import { describe, expect, it } from "vitest";
import {
  getAuthenticatedWorkspacePath,
  getSchoolSlugFromPath,
  getWorkspaceRoute,
  normalizeSchoolSlug,
} from "./workspaceRouting.js";

describe("workspace routing", () => {
  it("uses the root path as the common school entry page", () => {
    expect(getWorkspaceRoute("/")).toBe("entry");
  });

  it("reserves the platform path for platform administration", () => {
    expect(getWorkspaceRoute("/platform")).toBe("platform");
    expect(getWorkspaceRoute("/platform/")).toBe("platform");
    expect(normalizeSchoolSlug("platform")).toBeNull();
  });

  it("resolves a single valid path segment as a school slug", () => {
    expect(getWorkspaceRoute("/green-valley")).toBe("school");
    expect(getSchoolSlugFromPath("/green-valley/")).toBe("green-valley");
  });

  it("normalizes valid slugs and rejects invalid or nested paths", () => {
    expect(normalizeSchoolSlug(" Green-Valley ")).toBe("green-valley");
    expect(normalizeSchoolSlug("green_valley")).toBeNull();
    expect(normalizeSchoolSlug("two/segments")).toBeNull();
    expect(getWorkspaceRoute("/green-valley/students")).toBe("not-found");
    expect(getWorkspaceRoute("/%E0%A4%A")).toBe("not-found");
  });

  it("sends authenticated users to the route associated with their account", () => {
    expect(getAuthenticatedWorkspacePath("platform_admin")).toBe("/platform");
    expect(getAuthenticatedWorkspacePath("school_admin", "green-valley")).toBe("/green-valley");
  });
});
