import { useOptionalTheme } from "../../theme/useTheme.js";
import { ThemeSwitcher as SharedThemeSwitcher } from "@school-erp/design-system/web";

export function ThemeSwitcher({ compact = false }) {
  const themeContext = useOptionalTheme();
  if (!themeContext) return null;
  return <SharedThemeSwitcher theme={themeContext.theme} setTheme={themeContext.setTheme} compact={compact} />;
}
