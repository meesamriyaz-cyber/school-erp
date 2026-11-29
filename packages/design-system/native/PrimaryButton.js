import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import { useTheme } from './theme/useTheme.js';
import { radius, spacing, typography } from '../src/tokens.js';

const getVariants = (colors) => ({
  primary: { backgroundColor: colors.primary, borderColor: colors.primary, textColor: colors.white },
  secondary: { backgroundColor: colors.primarySoft, borderColor: colors.primarySoft, textColor: colors.primaryStrong },
  outline: { backgroundColor: colors.surface, borderColor: colors.borderStrong, textColor: colors.ink },
  ghost: { backgroundColor: 'transparent', borderColor: 'transparent', textColor: colors.primary },
  danger: { backgroundColor: colors.danger, borderColor: colors.danger, textColor: colors.white },
});

export function PrimaryButton({
  label,
  onPress,
  disabled = false,
  loading = false,
  variant = 'primary',
  size = 'md',
  icon = null,
  style,
  accessibilityLabel,
  showArrow = true,
}) {
  const { colors } = useTheme();
  const palette = getVariants(colors)[variant] || getVariants(colors).primary;
  const isDisabled = disabled || loading;

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel || label}
      accessibilityState={{ disabled: isDisabled, busy: loading }}
      disabled={isDisabled}
      onPress={onPress}
      style={({ pressed }) => [
        styles.button,
        size === 'sm' && styles.small,
        size === 'lg' && styles.large,
        { backgroundColor: palette.backgroundColor, borderColor: palette.borderColor },
        isDisabled && styles.disabled,
        pressed && !isDisabled && styles.pressed,
        style,
      ]}
    >
      {loading ? (
        <ActivityIndicator size="small" color={palette.textColor} />
      ) : (
        <View style={styles.content}>
          {icon}
          <Text style={[styles.label, { color: palette.textColor }, variant === 'ghost' && styles.ghostLabel]}>{label}</Text>
          {showArrow && <Text accessibilityElementsHidden style={[styles.arrow, { color: palette.textColor }]}>→</Text>}
        </View>
      )}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  button: {
    minHeight: 56,
    paddingHorizontal: spacing.lg,
    borderWidth: 1,
    borderRadius: radius.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  small: { minHeight: 40, paddingHorizontal: spacing.md, borderRadius: radius.sm },
  large: { minHeight: 60, paddingHorizontal: spacing.xl, borderRadius: radius.lg },
  content: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: spacing.sm },
  disabled: { opacity: 0.55 },
  pressed: { opacity: 0.88, transform: [{ scale: 0.99 }] },
  label: { fontSize: typography.md, fontWeight: '750', fontFamily: typography.fontFamily },
  arrow: { fontSize: typography.xl, fontWeight: '600' },
  ghostLabel: { fontWeight: '700' },
});
