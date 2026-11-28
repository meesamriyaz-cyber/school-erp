import { Monitor, Moon, Sun } from "lucide-react";
import { useTheme } from "../../theme/ThemeProvider";

export function ThemeSwitcher({ compact = false }) {
  const { theme, setTheme } = useTheme();
  const options = [
    { value: "light", label: "Light", Icon: Sun },
    { value: "dark", label: "Dark", Icon: Moon },
    { value: "system", label: "System", Icon: Monitor },
  ];

  return (
    <div className={`se-theme-switcher${compact ? " se-theme-switcher--compact" : ""}`} role="group" aria-label="Appearance">
      {options.map(({ value, label, Icon }) => (
        <button
          key={value}
          type="button"
          className={`se-theme-switcher__option${theme === value ? " is-active" : ""}`}
          onClick={() => setTheme(value)}
          aria-pressed={theme === value}
          title={`${label} theme`}
        >
          <Icon size={16} aria-hidden="true" />
          {!compact && <span>{label}</span>}
        </button>
      ))}
    </div>
  );
}
