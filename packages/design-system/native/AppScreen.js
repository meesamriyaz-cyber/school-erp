import { StyleSheet } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTheme } from './theme/useTheme.js';
export function AppScreen({ children, style, edges = ['top', 'bottom'] }) {
  const { colors } = useTheme();
  return (
    <SafeAreaView edges={edges} style={[styles.container, style, { backgroundColor: colors.background }]}>
      {children}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
});
