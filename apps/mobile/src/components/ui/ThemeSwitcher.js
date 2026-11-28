import { StyleSheet, Text, TouchableOpacity, View } from "react-native";
import { Moon, Monitor, Sun } from "lucide-react-native";
import { radius, spacing, typography } from "../../theme/tokens";
import { useTheme } from "../../theme/ThemeProvider";

const OPTIONS = [
  { value: "light", label: "Light", Icon: Sun },
  { value: "dark", label: "Dark", Icon: Moon },
  { value: "system", label: "System", Icon: Monitor },
];

export function ThemeSwitcher({ compact = false, style }) {
  const { theme, setTheme, colors } = useTheme();
  return (
    <View accessibilityRole="radiogroup" accessibilityLabel="Appearance" style={[styles.container, { backgroundColor: colors.surfaceMuted, borderColor: colors.border }, style]}>
      {OPTIONS.map(({ value, label, Icon }) => {
        const selected = theme === value;
        return (
          <TouchableOpacity
            key={value}
            accessibilityRole="radio"
            accessibilityState={{ selected }}
            accessibilityLabel={`${label} theme`}
            onPress={() => setTheme(value)}
            style={[styles.option, compact && styles.optionCompact, selected && { backgroundColor: colors.surface, shadowColor: colors.ink }]}
          >
            <Icon size={16} color={selected ? colors.primaryStrong : colors.muted} />
            {!compact ? <Text style={[styles.label, { color: selected ? colors.primaryStrong : colors.muted }]}>{label}</Text> : null}
          </TouchableOpacity>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flexDirection: "row", alignItems: "center", gap: 3, padding: 4, borderWidth: 1, borderRadius: radius.pill, alignSelf: "flex-start" },
  option: { minHeight: 36, minWidth: 38, paddingHorizontal: spacing.sm, borderRadius: radius.pill, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 6 },
  optionCompact: { minHeight: 32, minWidth: 30, paddingHorizontal: 5 },
  label: { fontSize: typography.xs, fontWeight: "700" },
});
