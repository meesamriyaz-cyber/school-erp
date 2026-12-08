import { createContext, useContext, useEffect, useMemo, useState } from "react";
import { restoreSession, login as performLogin, logout as performLogout } from "../services/authService";
import { apiRequest, setSessionExpiredHandler, setAccessToken } from "../services/apiClient";
import { secureStorage } from "./secureStorage";

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [schoolContext, setSchoolContext] = useState(null);
  const [status, setStatus] = useState("loading");

  const loadSchoolContext = async (authenticatedUser) => {
    if (!authenticatedUser || authenticatedUser.role === "platform_admin") {
      setSchoolContext(null);
      return null;
    }
    const response = await apiRequest("/school/context");
    const context = response?.data || null;
    if (!context?.school?.slug) throw new Error("School workspace context is unavailable.");
    setSchoolContext(context);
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
        if (restoredUser) await loadSchoolContext(restoredUser);
        setUser(restoredUser);
        setStatus(restoredUser ? "authenticated" : "unauthenticated");
      })
      .catch(async () => {
        setAccessToken(null);
        await secureStorage.clearRefreshToken();
        setUser(null);
        setSchoolContext(null);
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

  const value = useMemo(() => ({ user, schoolContext, status, signIn, signOut }), [user, schoolContext, status]);
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) throw new Error("useAuth must be used inside AuthProvider");
  return context;
}
