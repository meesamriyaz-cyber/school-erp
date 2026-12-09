import { describe, expect, it } from "vitest";
import {
  getAuthenticatedWorkspacePath,
  getSchoolSlugFromPath,
  getWorkspaceRoute,
  normalizeSchoolSlug,
  PLATFORM_ADMIN_PATH,
  SCHOOL_ENTRY_PATH,
  LAST_SCHOOL_SLUG_STORAGE_KEY,
  clearSavedSchoolSlug,
  getSavedSchoolSlug,
  saveSchoolSlug,
} from "../lib/workspaceRouting.js";

describe("workspace routing", () => {
  it("uses the root path as the common school entry page", () => {
    expect(SCHOOL_ENTRY_PATH).toBe("/");
    expect(getWorkspaceRoute("/")).toBe("entry");
    expect(getWorkspaceRoute("////")).toBe("entry");
  });

  it("reserves /platform for platform administration", () => {
    expect(PLATFORM_ADMIN_PATH).toBe("/platform");
    expect(getWorkspaceRoute("/platform")).toBe("platform");
    expect(getWorkspaceRoute("/platform/")).toBe("platform");
    expect(normalizeSchoolSlug("platform")).toBeNull();
    expect(getWorkspaceRoute("/platform-admin")).toBe("not-found");
    expect(normalizeSchoolSlug("platform-admin")).toBeNull();
  });

  it("recognizes a valid school slug in the first path segment", () => {
    expect(getWorkspaceRoute("/green-valley")).toBe("school");
    expect(getSchoolSlugFromPath("/green-valley/")).toBe("green-valley");
  });

  it("rejects malformed, nested and reserved school paths", () => {
    expect(getWorkspaceRoute("/green-valley/students")).toBe("not-found");
    expect(getWorkspaceRoute("/green_valley")).toBe("not-found");
    expect(getWorkspaceRoute("/%E0%A4%A")).toBe("not-found");
    expect(normalizeSchoolSlug(" Green-Valley ")).toBe("green-valley");
    expect(normalizeSchoolSlug("green_valley")).toBeNull();
    expect(normalizeSchoolSlug("platform")).toBeNull();
  });

  it("maps authenticated users to their account-specific workspace", () => {
    expect(getAuthenticatedWorkspacePath("platform_admin")).toBe("/platform");
    expect(getAuthenticatedWorkspacePath("school_admin", "green-valley")).toBe("/green-valley");
    expect(getAuthenticatedWorkspacePath("principal", "st-marys")).toBe("/st-marys");
    expect(getAuthenticatedWorkspacePath("teacher", "st-marys")).toBe("/st-marys");
  });
  it("persists a normalized school choice for the next visit", () => {
    const values = new Map();
    const storage = { getItem: (key) => values.get(key) ?? null, setItem: (key, value) => values.set(key, value), removeItem: (key) => values.delete(key) };
    expect(saveSchoolSlug(" Green-Valley ", storage)).toBe(true);
    expect(values.get(LAST_SCHOOL_SLUG_STORAGE_KEY)).toBe("green-valley");
    expect(getSavedSchoolSlug(storage)).toBe("green-valley");
  });

  it("rejects invalid saved slugs and safely handles unavailable storage", () => {
    const storage = { getItem: () => "platform", setItem: () => { throw new Error("storage blocked"); }, removeItem: () => { throw new Error("storage blocked"); } };
    expect(getSavedSchoolSlug(storage)).toBeNull();
    expect(saveSchoolSlug("platform", storage)).toBe(false);
    expect(getSavedSchoolSlug({ getItem: () => { throw new Error("storage blocked"); } })).toBeNull();
  });

  it("clears only the expected saved school when its URL is invalid", () => {
    const values = new Map([[LAST_SCHOOL_SLUG_STORAGE_KEY, "green-valley"]]);
    const storage = { getItem: (key) => values.get(key) ?? null, setItem: (key, value) => values.set(key, value), removeItem: (key) => values.delete(key) };
    expect(clearSavedSchoolSlug("another-school", storage)).toBe(false);
    expect(getSavedSchoolSlug(storage)).toBe("green-valley");
    expect(clearSavedSchoolSlug("green-valley", storage)).toBe(true);
    expect(getSavedSchoolSlug(storage)).toBeNull();
  });

});
