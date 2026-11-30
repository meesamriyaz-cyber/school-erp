export const SCHOOL_ENTRY_PATH = "/";
export const PLATFORM_ADMIN_PATH = "/platform";

const SCHOOL_SLUG_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const RESERVED_SCHOOL_SLUGS = new Set(["platform", "platform-admin"]);

export function normalizeSchoolSlug(value) {
  if (typeof value !== "string") return null;
  const slug = value.trim().toLowerCase();
  if (!slug || slug.length > 80 || !SCHOOL_SLUG_PATTERN.test(slug) || RESERVED_SCHOOL_SLUGS.has(slug)) {
    return null;
  }
  return slug;
}

export function getWorkspaceRoute(pathname) {
  const normalizedPath = pathname?.replace(/\/+$/, "") || "/";
  if (normalizedPath === "/") return "entry";
  if (normalizedPath === PLATFORM_ADMIN_PATH) return "platform";

  const match = normalizedPath.match(/^\/([^/]+)$/);
  if (!match) return "not-found";

  try {
    const slug = normalizeSchoolSlug(decodeURIComponent(match[1]));
    return slug ? "school" : "not-found";
  } catch {
    return "not-found";
  }
}

export function getSchoolSlugFromPath(pathname) {
  if (getWorkspaceRoute(pathname) !== "school") return null;
  const segment = pathname.replace(/\/+$/, "").slice(1);
  try {
    return normalizeSchoolSlug(decodeURIComponent(segment));
  } catch {
    return null;
  }
}

export function getAuthenticatedWorkspacePath(role, tenantSlug) {
  if (role === "platform_admin") return PLATFORM_ADMIN_PATH;
  const slug = normalizeSchoolSlug(tenantSlug);
  return slug ? "/" + slug : SCHOOL_ENTRY_PATH;
}
