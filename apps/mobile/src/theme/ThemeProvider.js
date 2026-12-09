import { useEffect, useMemo, useState } from "react";
import { ThemeContext, useTheme } from "@school-erp/design-system/native";
import { Appearance, Platform, useColorScheme } from "react-native";
import * as SecureStore from "expo-secure-store";
import { getThemeColors } from "./tokens";
import { useAuth } from "../auth/AuthProvider";

const STORAGE_KEY = "schoolsuite-theme";

async function readThemePreference() {
  try {
    if (Platform.OS === "web") return window.localStorage.getItem(STORAGE_KEY);
    return await SecureStore.getItemAsync(STORAGE_KEY);
  } catch { return null; }
}

async function writeThemePreference(value) {
  try {
    if (Platform.OS === "web") window.localStorage.setItem(STORAGE_KEY, value);
    else await SecureStore.setItemAsync(STORAGE_KEY, value);
  } catch { /* Keep the selected theme for this session. */ }
}

function validHex(value) {
  return typeof value === "string" && /^#(?:[0-9a-f]{3}|[0-9a-f]{6})$/i.test(value);
}
function rgb(hex) {
  const raw = hex.slice(1);
  const full = raw.length === 3 ? raw.split("").map((part) => part + part).join("") : raw;
  return [0, 2, 4].map((index) => parseInt(full.slice(index, index + 2), 16));
}
function blendHex(foreground, background, amount) {
  const a = rgb(foreground), b = rgb(background);
  return "#" + a.map((value, index) => Math.round(value * (1 - amount) + b[index] * amount).toString(16).padStart(2, "0")).join("");
}

export function ThemeProvider({ children }) {
  const systemScheme = useColorScheme();
  const { schoolContext, schoolPreview, user } = useAuth();
  const [theme, setThemeState] = useState("system");
  const [ready, setReady] = useState(false);

  useEffect(() => {
    let active = true;
    readThemePreference().then((stored) => {
      if (active && ["light", "dark", "system"].includes(stored)) setThemeState(stored);
    }).finally(() => { if (active) setReady(true); });
    return () => { active = false; };
  }, []);

  const resolvedTheme = theme === "system" ? (systemScheme === "dark" ? "dark" : "light") : theme;
  const school = schoolContext?.school || schoolPreview;
  const branding = school?.branding || {};
  const colors = useMemo(() => {
    const base = getThemeColors(resolvedTheme);
    if ((user?.role === "platform_admin") || !validHex(branding.primaryColor)) return base;
    const primary = branding.primaryColor.toLowerCase();
    const secondary = validHex(branding.secondaryColor) ? branding.secondaryColor.toLowerCase() : blendHex(primary, "#101820", 0.28);
    return {
      ...base,
      primary,
      primaryStrong: blendHex(primary, "#101820", 0.24),
      primarySoft: blendHex(primary, "#ffffff", 0.88),
      accent: validHex(branding.accentColor) ? branding.accentColor.toLowerCase() : secondary,
      ...(validHex(branding.backgroundColor) ? { background: branding.backgroundColor.toLowerCase() } : {}),
      ...(validHex(branding.surfaceColor) ? { surface: branding.surfaceColor.toLowerCase() } : {}),
      ...(validHex(branding.textColor) ? { ink: branding.textColor.toLowerCase() } : {}),
    };
  }, [resolvedTheme, user, branding.primaryColor, branding.secondaryColor, branding.accentColor, branding.backgroundColor, branding.surfaceColor, branding.textColor]);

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

export { useTheme };
