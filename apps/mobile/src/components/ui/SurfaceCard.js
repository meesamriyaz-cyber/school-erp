import { StyleSheet } from 'react-native';
import Animated from 'react-native-reanimated';
import { elevation, radius, spacing } from '../../theme/tokens';
import { useTheme } from '../../theme/ThemeProvider';

export function SurfaceCard({ children, style, padding = spacing.lg, elevated = false, ...props }) {
  const { colors } = useTheme();
  return (
    <Animated.View
      {...props}
      style={[
        styles.card,
        { padding, borderColor: colors.border, backgroundColor: colors.surface },
        elevated && [styles.elevated, { shadowColor: colors.ink }],
        style,
      ]}
    >
      {children}
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  card: { minWidth: 0, borderWidth: 1, borderRadius: radius.lg },
  elevated: elevation.card,
});
