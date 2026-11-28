import { StyleSheet } from 'react-native';
import Animated from 'react-native-reanimated';

import { colors, elevation, radius, spacing } from '../../theme/tokens';

export function SurfaceCard({ children, style, padding = spacing.lg, elevated = false, ...props }) {
  return (
    <Animated.View
      {...props}
      style={[
        styles.card,
        { padding },
        elevated && styles.elevated,
        style,
      ]}
    >
      {children}
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  card: {
    minWidth: 0,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.lg,
    backgroundColor: colors.surface,
  },
  elevated: elevation.card,
});
