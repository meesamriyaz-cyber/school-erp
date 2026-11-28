import { useContext } from "react";
import { ThemeContext } from "./ThemeContext.js";

export function useOptionalTheme() {
  return useContext(ThemeContext);
}

export function useTheme() {
  const context = useOptionalTheme();
  if (!context) throw new Error("useTheme must be used inside ThemeProvider");
  return context;
}
