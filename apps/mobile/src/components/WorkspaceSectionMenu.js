import { useState } from "react";
import { Modal, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";

/** Compact, touch-friendly section navigation shared by teacher and student apps. */
export function WorkspaceSectionMenu({ items, value, onChange, colors, title = "Workspace sections" }) {
  const [open, setOpen] = useState(false);
  const active = items.find((item) => item.value === value) || items[0];
  return (
    <>
      <Pressable accessibilityRole="button" accessibilityLabel={title} accessibilityState={{ expanded: open }} onPress={() => setOpen(true)} style={[styles.trigger, { backgroundColor: colors.surface, borderColor: colors.border }]}>
        <View style={styles.triggerCopy}>
          <Text style={[styles.triggerLabel, { color: colors.muted }]}>{title}</Text>
          <Text numberOfLines={1} style={[styles.triggerValue, { color: colors.ink }]}>{active?.label || "Choose a section"}</Text>
        </View>
        <Text style={[styles.chevron, { color: colors.primary }]}>⌄</Text>
      </Pressable>
      <Modal visible={open} transparent animationType="fade" onRequestClose={() => setOpen(false)}>
        <Pressable style={styles.backdrop} onPress={() => setOpen(false)}>
          <Pressable onPress={() => {}} style={[styles.sheet, { backgroundColor: colors.surface, borderColor: colors.border }]}>
            <View style={styles.sheetHeading}>
              <Text style={[styles.sheetTitle, { color: colors.ink }]}>{title}</Text>
              <Pressable accessibilityRole="button" accessibilityLabel="Close navigation" hitSlop={12} onPress={() => setOpen(false)}><Text style={[styles.close, { color: colors.muted }]}>✕</Text></Pressable>
            </View>
            <ScrollView contentContainerStyle={styles.options}>
              {items.map((item) => {
                const selected = item.value === value;
                return <Pressable key={item.value} accessibilityRole="button" accessibilityState={{ selected }} onPress={() => { onChange(item.value); setOpen(false); }} style={[styles.option, { borderColor: selected ? colors.primary : colors.border, backgroundColor: selected ? colors.primarySoft : colors.surface }]}>
                  <Text style={[styles.optionText, { color: selected ? colors.primary : colors.ink }]}>{item.label}</Text>
                  {selected ? <Text style={[styles.check, { color: colors.primary }]}>✓</Text> : null}
                </Pressable>;
              })}
            </ScrollView>
          </Pressable>
        </Pressable>
      </Modal>
    </>
  );
}

const styles = StyleSheet.create({
  trigger: { minHeight: 58, borderWidth: 1, borderRadius: 14, paddingHorizontal: 15, paddingVertical: 10, flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 12 },
  triggerCopy: { flex: 1, gap: 3 },
  triggerLabel: { fontSize: 10, fontWeight: "800", letterSpacing: 0.7, textTransform: "uppercase" },
  triggerValue: { fontSize: 14, fontWeight: "800" },
  chevron: { fontSize: 23, fontWeight: "800" },
  backdrop: { flex: 1, justifyContent: "flex-end", backgroundColor: "rgba(12,20,35,0.48)", padding: 12 },
  sheet: { maxHeight: "78%", borderWidth: 1, borderRadius: 22, padding: 16, gap: 14 },
  sheetHeading: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  sheetTitle: { fontSize: 17, fontWeight: "900" },
  close: { fontSize: 18, padding: 4 },
  options: { gap: 8, paddingBottom: 8 },
  option: { minHeight: 48, borderWidth: 1, borderRadius: 12, paddingHorizontal: 14, flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 10 },
  optionText: { flex: 1, fontSize: 13, fontWeight: "750" },
  check: { fontSize: 17, fontWeight: "900" },
});
