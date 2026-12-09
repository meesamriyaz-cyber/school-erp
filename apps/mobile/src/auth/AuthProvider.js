import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import * as SecureStore from "expo-secure-store";
import { restoreSession, login as performLogin, logout as performLogout } from "../services/authService";
import { apiRequest, setSessionExpiredHandler, setAccessToken } from "../services/apiClient";
import { secureStorage } from "./secureStorage";

const AuthContext = createContext(null);
const LAST_SCHOOL_SLUG_KEY = "school-erp-mobile-last-school-slug";

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [schoolContext, setSchoolContext] = useState(null);
  const [schoolPreview, setSchoolPreview] = useState(null);
  const [status, setStatus] = useState("loading");
  const schoolSelectionRequest = useRef(0);

  const selectSchool = useCallback(async (slug) => {
    const normalizedSlug = String(slug || "").trim().toLowerCase();
    if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(normalizedSlug)) throw new Error("Enter a valid school URL.");
    const requestId = ++schoolSelectionRequest.current;
    setSchoolPreview(null);
    setSchoolContext(null);
    const response = await apiRequest(`/school/identity/${encodeURIComponent(normalizedSlug)}`, { auth: false, retryAuth: false });
    const identity = response?.data?.school;
    if (requestId !== schoolSelectionRequest.current) throw new Error("A newer school selection has replaced this request.");
    if (!identity?.slug) throw new Error("School not found. Check the school URL and try again.");
    setSchoolPreview(identity);
    await SecureStore.setItemAsync(LAST_SCHOOL_SLUG_KEY, identity.slug).catch(() => {});
    return identity;
  }, []);

  const loadSchoolContext = async (authenticatedUser) => {
    if (!authenticatedUser || authenticatedUser.role === "platform_admin") {
      setSchoolContext(null);
      setSchoolPreview(null);
      return null;
    }
    const response = await apiRequest("/school/context");
    const context = response?.data || null;
    if (!context?.school?.slug) throw new Error("School workspace context is unavailable.");
    setSchoolContext(context);
    setSchoolPreview(context.school);
    return context;
  };

  useEffect(() => {
    setSessionExpiredHandler(() => {
      setUser(null);
      setSchoolContext(null);
      setStatus("unauthenticated");
    });

    restoreSession()
      .then(async (restoredUser) => {
        if (restoredUser) {
          await loadSchoolContext(restoredUser);
        } else {
          const savedSlug = await SecureStore.getItemAsync(LAST_SCHOOL_SLUG_KEY).catch(() => null);
          if (savedSlug) {
            try {
              const response = await apiRequest(`/school/identity/${encodeURIComponent(savedSlug)}`, { auth: false, retryAuth: false });
              const identity = response?.data?.school;
              if (identity?.slug) setSchoolPreview(identity);
              else await SecureStore.deleteItemAsync(LAST_SCHOOL_SLUG_KEY).catch(() => {});
            } catch {
              await SecureStore.deleteItemAsync(LAST_SCHOOL_SLUG_KEY).catch(() => {});
            }
          }
        }
        setUser(restoredUser);
        setStatus(restoredUser ? "authenticated" : "unauthenticated");
      })
      .catch(async () => {
        setAccessToken(null);
        await secureStorage.clearRefreshToken();
        setUser(null);
        setSchoolContext(null);
        setSchoolPreview(null);
        setStatus("unauthenticated");
      });
  }, []);

  const signIn = async (credentials) => {
    const authenticatedUser = await performLogin(credentials);
    try {
      await loadSchoolContext(authenticatedUser);
      setUser(authenticatedUser);
      setStatus("authenticated");
      return authenticatedUser;
    } catch (error) {
      await performLogout().catch(() => {});
      setUser(null);
      setSchoolContext(null);
      setSchoolPreview(null);
      setStatus("unauthenticated");
      throw error;
    }
  };

  const signOut = async () => {
    try {
      await performLogout();
    } finally {
      setUser(null);
      setSchoolContext(null);
      setStatus("unauthenticated");
    }
  };

  const value = useMemo(() => ({ user, schoolContext, schoolPreview, status, signIn, signOut, selectSchool }), [user, schoolContext, schoolPreview, status]);
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) throw new Error("useAuth must be used inside AuthProvider");
  return context;
}
