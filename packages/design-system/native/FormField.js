import { StyleSheet, Text, TextInput, View } from 'react-native';
import { radius, spacing, typography } from '../src/tokens.js';
import { useTheme } from './theme/useTheme.js';
export function FormField({
  label, hint, error, required = false, value, onChangeText, style, inputStyle, ...inputProps
}) {
  const { colors } = useTheme();
  return (
    <View style={[styles.field, style]}>
      {label ? <Text style={[styles.label, { color: colors.inkSoft }]}>{label}{required ? ' *' : ''}</Text> : null}
      <TextInput
        {...inputProps}
        value={value}
        onChangeText={onChangeText}
        placeholderTextColor={colors.mutedSoft}
        accessibilityLabel={inputProps.accessibilityLabel || label}
        style={[styles.input, { borderColor: error ? colors.danger : colors.borderStrong, color: colors.ink, backgroundColor: error ? colors.dangerSoft : colors.surface }, inputStyle]}
      />
      {error ? <Text accessibilityRole="alert" style={[styles.message, { color: colors.dangerInk }]}>{error}</Text> : hint ? <Text style={[styles.message, { color: colors.muted }]}>{hint}</Text> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  field: { gap: 7 },
  label: { fontSize: typography.sm, fontWeight: '750', fontFamily: typography.fontFamily },
  input: { minHeight: 48, paddingHorizontal: spacing.md, paddingVertical: spacing.sm, borderWidth: 1, borderRadius: radius.md, fontSize: typography.md, fontFamily: typography.fontFamily },
  message: { fontSize: typography.xs, lineHeight: 18, fontFamily: typography.fontFamily },
});
