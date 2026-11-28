import { createContext, useContext, useEffect, useMemo, useState } from "react";
import { Appearance, Platform, useColorScheme } from "react-native";
import * as SecureStore from "expo-secure-store";
import { getThemeColors } from "./tokens";

const ThemeContext = createContext(null);
const STORAGE_KEY = "schoolsuite-theme";

async function readThemePreference() {
  try {
    if (Platform.OS === "web") return window.localStorage.getItem(STORAGE_KEY);
    return await SecureStore.getItemAsync(STORAGE_KEY);
  } catch {
    return null;
  }
}

async function writeThemePreference(value) {
  try {
    if (Platform.OS === "web") window.localStorage.setItem(STORAGE_KEY, value);
    else await SecureStore.setItemAsync(STORAGE_KEY, value);
  } catch {
    // The selected theme remains active for this session if persistence is unavailable.
  }
}

export function ThemeProvider({ children }) {
  const systemScheme = useColorScheme();
  const [theme, setThemeState] = useState("system");
  const [ready, setReady] = useState(false);

  useEffect(() => {
    let active = true;
    readThemePreference()
      .then((stored) => {
        if (active && ["light", "dark", "system"].includes(stored)) setThemeState(stored);
      })
      .finally(() => { if (active) setReady(true); });
    return () => { active = false; };
  }, []);

  const resolvedTheme = theme === "system" ? (systemScheme === "dark" ? "dark" : "light") : theme;
  const colors = useMemo(() => getThemeColors(resolvedTheme), [resolvedTheme]);

  const setTheme = (nextTheme) => {
    if (!["light", "dark", "system"].includes(nextTheme)) return;
    setThemeState(nextTheme);
    void writeThemePreference(nextTheme);
  };

  useEffect(() => {
    Appearance.setColorScheme?.(theme === "system" ? "unspecified" : theme);
  }, [theme]);

  const value = useMemo(() => ({
    theme, resolvedTheme, colors, ready, setTheme,
    toggleTheme: () => setTheme(resolvedTheme === "dark" ? "light" : "dark"),
  }), [theme, resolvedTheme, colors, ready]);

  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

export function useTheme() {
  const context = useContext(ThemeContext);
  if (!context) throw new Error("useTheme must be used inside ThemeProvider");
  return context;
}
