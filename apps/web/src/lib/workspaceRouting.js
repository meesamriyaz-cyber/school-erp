export const SCHOOL_WORKSPACE_PATH = "/";
export const PLATFORM_ADMIN_PATH = "/platform-admin";

export function getWorkspaceRoute(pathname) {
  const normalizedPath = pathname?.replace(/\/+$/, "") || "/";
  if (normalizedPath === SCHOOL_WORKSPACE_PATH) return "school";
  if (normalizedPath === PLATFORM_ADMIN_PATH) return "platform";
  return "not-found";
}

export function getAuthenticatedWorkspacePath(role) {
  return role === "platform_admin"
    ? PLATFORM_ADMIN_PATH
    : SCHOOL_WORKSPACE_PATH;
}
