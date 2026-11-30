import { apiRequest } from "./apiClient";
import { secureStorage } from "../auth/secureStorage";
import { setAccessToken } from "./apiClient";

export async function login({ email, password, tenantSlug }) {
  const payload = await apiRequest("/auth/login", {
    method: "POST", auth: false, retryAuth: false,
    body: {
      email: email.trim().toLowerCase(),
      password,
      clientType: "mobile",
      tenantSlug: tenantSlug.trim().toLowerCase(),
    },
  });
  if (!payload?.accessToken || !payload?.refreshToken || !payload?.user) {
    throw new Error("The server returned an incomplete login response.");
  }
  if (payload.user.role === "platform_admin") {
    throw new Error("Platform administration is available only through the CuttingEdge platform web portal.");
  }
  setAccessToken(payload.accessToken);
  await secureStorage.setRefreshToken(payload.refreshToken);
  return payload.user;
}

export async function restoreSession() {
  const refreshToken = await secureStorage.getRefreshToken();
  if (!refreshToken) return null;
  const payload = await apiRequest("/auth/refresh", {
    method: "POST", auth: false, retryAuth: false,
    body: { clientType: "mobile", refreshToken },
  });
  if (!payload?.accessToken || !payload?.refreshToken || !payload?.user) {
    throw new Error("The server returned an incomplete session response.");
  }
  if (payload.user.role === "platform_admin") {
    await secureStorage.clearRefreshToken();
    throw new Error("Platform administrator sessions cannot be used in the school mobile app.");
  }
  setAccessToken(payload.accessToken);
  await secureStorage.setRefreshToken(payload.refreshToken);
  return payload.user;
}

export async function logout() {
  const refreshToken = await secureStorage.getRefreshToken();
  try {
    await apiRequest("/auth/logout", { method: "POST", auth: false, retryAuth: false, body: { clientType: "mobile", refreshToken } });
  } finally {
    setAccessToken(null);
    await secureStorage.clearRefreshToken();
  }
}

export async function requestPasswordReset({ email, tenantSlug }) {
  return apiRequest("/auth/password-reset/request", {
    method: "POST", auth: false, retryAuth: false,
    body: { email: email.trim().toLowerCase(), tenantSlug: tenantSlug.trim().toLowerCase() },
  });
}

export async function completePasswordReset({ email, tenantSlug, code, newPassword }) {
  return apiRequest("/auth/password-reset/complete", {
    method: "POST", auth: false, retryAuth: false,
    body: { email: email.trim().toLowerCase(), tenantSlug: tenantSlug.trim().toLowerCase(), code: code.trim(), newPassword },
  });
}
