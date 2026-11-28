import { useTheme } from "../../theme/useTheme.js";

const options = [
  { value: "light", label: "Light", symbol: "☀" },
  { value: "dark", label: "Dark", symbol: "☾" },
  { value: "system", label: "System", symbol: "◐" },
];

export function ThemeSwitcher({ compact = false }) {
  const { theme, setTheme } = useTheme();

  return (
    <div className={`se-theme-switcher${compact ? " se-theme-switcher--compact" : ""}`} role="group" aria-label="Appearance">
      {options.map(({ value, label, symbol }) => (
        <button
          key={value}
          type="button"
          className={`se-theme-switcher__option${theme === value ? " is-active" : ""}`}
          onClick={() => setTheme(value)}
          aria-pressed={theme === value}
          title={`${label} theme`}
        >
          <span className="se-theme-switcher__symbol" aria-hidden="true">{symbol}</span>
          {!compact && <span>{label}</span>}
        </button>
      ))}
    </div>
  );
}
