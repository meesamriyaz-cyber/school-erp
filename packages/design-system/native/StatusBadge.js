import { StyleSheet, Text, View } from 'react-native';
import { radius, spacing, typography } from '../src/tokens.js';
import { useTheme } from './theme/useTheme.js';
export function StatusBadge({ label, variant = 'neutral', dot = false, style }) {
  const { colors } = useTheme();
  const variants = {
    neutral: { background: colors.surfaceMuted, text: colors.muted },
    primary: { background: colors.primarySoft, text: colors.primaryStrong },
    success: { background: colors.successSoft, text: colors.successInk },
    warning: { background: colors.warningSoft, text: colors.warningInk },
    danger: { background: colors.dangerSoft, text: colors.dangerInk },
    info: { background: colors.infoSoft, text: colors.infoInk },
    violet: { background: colors.violetSoft, text: colors.violet },
  };
  const palette = variants[variant] || variants.neutral;

  return (
    <View style={[styles.badge, { backgroundColor: palette.background }, style]}>
      {dot && <View style={[styles.dot, { backgroundColor: palette.text }]} />}
      <Text style={[styles.label, { color: palette.text }]}>{label}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  badge: { alignSelf: 'flex-start', minHeight: 24, paddingHorizontal: spacing.sm, paddingVertical: 4, borderRadius: radius.pill, flexDirection: 'row', alignItems: 'center', gap: 6 },
  dot: { width: 6, height: 6, borderRadius: 3 },
  label: { fontSize: typography.xs, fontWeight: '750', fontFamily: typography.fontFamily },
});
