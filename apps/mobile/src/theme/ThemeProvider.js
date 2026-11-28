import { createContext, useContext, useEffect, useMemo, useState } from "react";
import { Appearance, useColorScheme } from "react-native";
import * as SecureStore from "expo-secure-store";
import { getThemeColors } from "./tokens";

const ThemeContext = createContext(null);
const STORAGE_KEY = "schoolsuite-theme";

export function ThemeProvider({ children }) {
  const systemScheme = useColorScheme();
  const [theme, setThemeState] = useState("system");
  const [ready, setReady] = useState(false);

  useEffect(() => {
    let active = true;
    SecureStore.getItemAsync(STORAGE_KEY)
      .then((stored) => {
        if (active && ["light", "dark", "system"].includes(stored)) setThemeState(stored);
      })
      .catch(() => {})
      .finally(() => { if (active) setReady(true); });
    return () => { active = false; };
  }, []);

  const resolvedTheme = theme === "system" ? (systemScheme === "dark" ? "dark" : "light") : theme;
  const colors = useMemo(() => getThemeColors(resolvedTheme), [resolvedTheme]);

  const setTheme = (nextTheme) => {
    if (!["light", "dark", "system"].includes(nextTheme)) return;
    setThemeState(nextTheme);
    SecureStore.setItemAsync(STORAGE_KEY, nextTheme).catch(() => {});
  };

  useEffect(() => {
    Appearance.setColorScheme?.(theme === "system" ? null : theme);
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
