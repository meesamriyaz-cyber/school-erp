import { StyleSheet, Text, TextInput, View } from 'react-native';

import { colors, radius, spacing, typography } from '../../theme/tokens';

export function FormField({
  label,
  hint,
  error,
  required = false,
  value,
  onChangeText,
  style,
  inputStyle,
  ...inputProps
}) {
  return (
    <View style={[styles.field, style]}>
      {label ? <Text style={styles.label}>{label}{required ? ' *' : ''}</Text> : null}
      <TextInput
        {...inputProps}
        value={value}
        onChangeText={onChangeText}
        placeholderTextColor={colors.mutedSoft}
        accessibilityLabel={inputProps.accessibilityLabel || label}
        style={[styles.input, error && styles.inputError, inputStyle]}
      />
      {error ? <Text accessibilityRole="alert" style={styles.error}>{error}</Text> : hint ? <Text style={styles.hint}>{hint}</Text> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  field: { gap: 7 },
  label: { color: colors.inkSoft, fontSize: typography.sm, fontWeight: '700' },
  input: {
    minHeight: 48,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    borderRadius: radius.md,
    color: colors.ink,
    backgroundColor: colors.surface,
    fontSize: typography.md,
  },
  inputError: { borderColor: colors.danger, backgroundColor: colors.dangerSoft },
  hint: { color: colors.muted, fontSize: typography.xs, lineHeight: 17 },
  error: { color: colors.dangerInk, fontSize: typography.xs, lineHeight: 17 },
});
