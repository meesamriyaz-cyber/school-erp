import { useState } from "react";
import { router } from "expo-router";
import { KeyboardAvoidingView, Platform, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import { AppScreen } from "../../components/AppScreen";
import { PrimaryButton } from "../../components/PrimaryButton";
import { useAuth } from "../../auth/AuthProvider";
import { useTheme } from "../../theme/ThemeProvider";
import { radius, spacing, typography } from "../../theme/tokens";

export default function FindSchoolScreen() {
  const { selectSchool } = useAuth();
  const { colors } = useTheme();
  const [slug, setSlug] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const styles = StyleSheet.create({
    screen: { flex: 1, paddingHorizontal: spacing.xl, paddingTop: spacing.xl, backgroundColor: colors.background },
    scroll: { flexGrow: 1, justifyContent: "center", paddingBottom: spacing.xxl, gap: spacing.lg },
    brand: { flexDirection: "row", alignItems: "center", gap: spacing.md, marginBottom: spacing.xl },
    mark: { width: 50, height: 50, borderRadius: 15, backgroundColor: colors.primary, alignItems: "center", justifyContent: "center" },
    markText: { color: "#FFFFFF", fontWeight: "900", fontSize: 16 },
    brandName: { color: colors.ink, fontWeight: "900", fontSize: 17, letterSpacing: 1.1 },
    caption: { color: colors.muted, fontSize: 9, fontWeight: "800", letterSpacing: 1.5, marginTop: 3 },
    kicker: { color: colors.accent, fontSize: 10, fontWeight: "900", letterSpacing: 1.5 },
    title: { color: colors.ink, fontSize: 32, fontWeight: "900", letterSpacing: -1, lineHeight: 39 },
    description: { color: colors.muted, fontSize: 14, lineHeight: 22 },
    field: { gap: 9 },
    label: { color: colors.ink, fontSize: 12, fontWeight: "800" },
    input: { minHeight: 56, borderWidth: 1, borderColor: colors.border, borderRadius: radius.md, paddingHorizontal: 15, backgroundColor: colors.surface, color: colors.ink, fontSize: 15 },
    helper: { color: colors.muted, fontSize: 11 },
    error: { color: colors.danger, backgroundColor: colors.dangerSoft, padding: 12, borderRadius: radius.md, fontSize: 12 },
    foot: { color: colors.muted, textAlign: "center", fontSize: 11, lineHeight: 18, marginTop: spacing.md },
  });
  const submit = async () => {
    setError("");
    const normalized = slug.trim().toLowerCase();
    if (!normalized) { setError("Enter the school URL provided by your school administrator."); return; }
    setBusy(true);
    try {
      const school = await selectSchool(normalized);
      router.push({ pathname: "/(auth)/login", params: { tenantSlug: school.slug } });
    } catch (err) { setError(err?.message || "Unable to find that school."); }
    finally { setBusy(false); }
  };
  return <AppScreen style={styles.screen}>
    <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === "ios" ? "padding" : undefined}>
      <ScrollView contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled">
        <View style={styles.brand}><View style={styles.mark}><Text style={styles.markText}>SE</Text></View><View><Text style={styles.brandName}>SCHOOL ERP</Text><Text style={styles.caption}>SCHOOL MANAGEMENT PLATFORM</Text></View></View>
        <View style={{ gap: spacing.md }}>
          <Text style={styles.kicker}>SECURE SCHOOL ACCESS</Text>
          <Text style={styles.title}>Find your school</Text>
          <Text style={styles.description}>Enter the school URL provided by your school administrator.</Text>
        </View>
        <View style={styles.field}>
          <Text style={styles.label}>School URL</Text>
          <TextInput value={slug} onChangeText={value => setSlug(value.replace(/^\\/+|\\/+$/g, "").toLowerCase())} autoCapitalize="none" autoCorrect={false} autoComplete="off" placeholder="e.g. green-valley" placeholderTextColor={colors.muted} style={styles.input} returnKeyType="go" onSubmitEditing={submit}/>
          <Text style={styles.helper}>Enter only the school code, e.g. green-valley</Text>
        </View>
        {error ? <Text accessibilityRole="alert" style={styles.error}>{error}</Text> : null}
        <PrimaryButton label={busy ? "Finding your school…" : "Continue to school"} disabled={busy} onPress={submit}/>
        <Text style={styles.foot}>Your school's account and data are protected by tenant-specific access controls.</Text>
      </ScrollView>
    </KeyboardAvoidingView>
  </AppScreen>;
}
