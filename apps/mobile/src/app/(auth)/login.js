import { useEffect, useMemo, useState } from "react";
import { Link, router, useLocalSearchParams } from "expo-router";
import { Image, KeyboardAvoidingView, Platform, ScrollView, StyleSheet, Text, TextInput, View, Pressable } from "react-native";
import { useAuth } from "../../auth/AuthProvider";
import { requestPasswordReset, completePasswordReset } from "../../services/authService";
import { AppScreen } from "../../components/AppScreen";
import { PrimaryButton } from "../../components/PrimaryButton";
import { radius, spacing, typography } from "../../theme/tokens";
import { useTheme } from "../../theme/ThemeProvider";

export default function LoginScreen() {
  const { signIn, selectSchool, schoolPreview } = useAuth();
  const { colors } = useTheme();
  const params = useLocalSearchParams();
  const tenantSlug = String(params.tenantSlug || schoolPreview?.slug || "").trim().toLowerCase();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [resetStep, setResetStep] = useState("login");
  const [resetCode, setResetCode] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [notice, setNotice] = useState("");
  const styles = useMemo(() => createStyles(colors), [colors]);
  useEffect(() => { if (tenantSlug && schoolPreview?.slug !== tenantSlug) selectSchool(tenantSlug).catch(err => setError(err?.message || "Unable to load school details.")); }, [tenantSlug]);

  const requestReset = async () => {
    setError(""); setNotice("");
    if (!email.trim() || !tenantSlug) {
      setError("Enter your account email and school code."); return;
    }
    setBusy(true);
    try {
      const result = await requestPasswordReset({ email, tenantSlug });
      setNotice(result?.message || "If the account is eligible, a reset code has been sent.");
      setResetStep("complete");
    } catch (err) {
      setError(err?.message || "Unable to request a reset code.");
    } finally { setBusy(false); }
  };

  const finishReset = async () => {
    setError(""); setNotice("");
    if (!/^\d{6}$/.test(resetCode) || !newPassword) {
      setError("Enter the six-digit code and a new password."); return;
    }
    setBusy(true);
    try {
      const result = await completePasswordReset({ email, tenantSlug, code: resetCode, newPassword });
      setNotice(result?.message || "Password reset successfully.");
      setResetStep("login"); setPassword(""); setResetCode(""); setNewPassword("");
    } catch (err) {
      setError(err?.message || "Unable to reset password.");
    } finally { setBusy(false); }
  };

  const submit = async () => {
    setError("");
    if (!email.trim() || !password || (accountType === "school" && !tenantSlug.trim())) {
      setError("School URL, email and password are required.");
      return;
    }
    setBusy(true);
    try {
      await signIn({ email, password, tenantSlug, accountType: "school" });
      router.replace("/(app)");
    } catch (err) {
      setError(err?.message || "Unable to sign in. Please try again.");
    } finally { setBusy(false); }
  };

  return (
    <AppScreen style={styles.screen}>
      <KeyboardAvoidingView style={styles.flex} behavior={Platform.OS === "ios" ? "padding" : undefined}>
        <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.scroll}>
          <Link href="/(auth)/school" style={styles.backLink}>‹  Back</Link>
          <View style={styles.header}>
            {schoolPreview?.branding?.logoUrl && schoolPreview?.login?.showSchoolLogo !== false ? <Image source={{ uri: schoolPreview.branding.logoUrl }} style={styles.schoolLogo} resizeMode="contain"/> : <View style={styles.brandMark}><Text style={styles.brandInitials}>{(schoolPreview?.name || "SE").split(" ").map(part => part[0]).join("").slice(0,2).toUpperCase()}</Text></View>}
            <Text style={styles.kicker}>WELCOME BACK</Text>
            <Text style={styles.title}>{resetStep === "login" ? (schoolPreview?.login?.welcomeTitle || "Sign in to your school") : resetStep === "request" ? "Reset your password" : "Choose a new password"}</Text>
            <Text style={styles.description}>{resetStep === "login" ? (schoolPreview?.login?.welcomeMessage || "Secure access to your school community.") : resetStep === "request" ? "Enter your account email. Student recovery codes are sent to the linked guardian's verified email." : "Enter the six-digit code sent to your recovery email."}</Text>
            {schoolPreview?.name ? <Text style={styles.schoolName}>{schoolPreview.name}</Text> : null}
          </View>

          {resetStep !== "complete" && <View style={styles.field}>
            <Text style={styles.label}>{resetStep === "login" ? "Email address" : "Account email"}</Text>
            <TextInput value={email} onChangeText={setEmail} keyboardType="email-address" autoCapitalize="none" autoCorrect={false} placeholder="name@example.com" placeholderTextColor={colors.muted} style={styles.input} />
          </View>}

          {resetStep === "login" && <>
            <View style={styles.field}>
              <Text style={styles.label}>Password</Text>
              <View style={styles.passwordRow}>
                <TextInput value={password} onChangeText={setPassword} secureTextEntry={!showPassword} placeholder="Enter your password" placeholderTextColor={colors.muted} style={[styles.input, styles.passwordInput]} returnKeyType="go" onSubmitEditing={submit} />
                <Pressable onPress={() => setShowPassword(value => !value)} accessibilityRole="button" style={styles.showPassword}>
                  <Text style={styles.showText}>{showPassword ? "Hide" : "Show"}</Text>
                </Pressable>
              </View>
            </View>
            <Pressable onPress={() => { setError(""); setNotice(""); setResetStep("request"); }}>
              <Text style={styles.resetLink}>Forgot password?</Text>
            </Pressable>
            <PrimaryButton label={busy ? "Signing in…" : "Sign in"} disabled={busy} onPress={submit} />
            <Text style={styles.footnote}>Your credentials are sent securely to your school ERP server.</Text>
          </>}

          {resetStep === "request" && <View style={styles.resetPanel}>
            <PrimaryButton label={busy ? "Sending code…" : "Send reset code"} disabled={busy} onPress={requestReset} />
            <Pressable onPress={() => setResetStep("login")}><Text style={styles.resetLink}>Back to sign in</Text></Pressable>
          </View>}

          {resetStep === "complete" && <View style={styles.resetPanel}>
            <View style={styles.field}>
              <Text style={styles.label}>Six-digit email code</Text>
              <TextInput value={resetCode} onChangeText={value => setResetCode(value.replace(/\D/g, "").slice(0, 6))} keyboardType="number-pad" autoComplete="one-time-code" maxLength={6} placeholder="000000" placeholderTextColor={colors.muted} style={styles.input} />
            </View>
            <View style={styles.field}>
              <Text style={styles.label}>New password</Text>
              <TextInput value={newPassword} onChangeText={setNewPassword} secureTextEntry placeholder="Enter a new password" placeholderTextColor={colors.muted} style={styles.input} />
            </View>
            <PrimaryButton label={busy ? "Updating password…" : "Reset password"} disabled={busy} onPress={finishReset} />
            <Pressable onPress={requestReset}><Text style={styles.resetLink}>Send another code</Text></Pressable>
            <Pressable onPress={() => setResetStep("login")}><Text style={styles.resetLink}>Back to sign in</Text></Pressable>
          </View>}

          {error ? <Text accessibilityRole="alert" style={styles.error}>{error}</Text> : null}
          {notice ? <Text accessibilityRole="status" style={styles.notice}>{notice}</Text> : null}
        </ScrollView>
      </KeyboardAvoidingView>
    </AppScreen>
  );
}

const createStyles = (colors) => StyleSheet.create({
  screen: { flex: 1, paddingHorizontal: spacing.xl, paddingTop: spacing.lg, backgroundColor: colors.background },
  flex: { flex: 1 },
  scroll: { flexGrow: 1, paddingBottom: spacing.xl, gap: spacing.lg },
  backLink: { color: colors.primary, fontSize: typography.md, fontWeight: "700", paddingVertical: spacing.sm },
  header: { gap: spacing.sm },
  brandMark: { width: 48, height: 48, borderRadius: radius.md, backgroundColor: colors.primary, alignItems: "center", justifyContent: "center", marginBottom: spacing.sm },
  brandInitials: { color: colors.white, fontSize: typography.md, fontWeight: "800" },
  schoolLogo: { width: 58, height: 58, borderRadius: 14, backgroundColor: colors.surface, marginBottom: spacing.sm },
  schoolName: { color: colors.primary, fontSize: typography.sm, fontWeight: "800" },
  kicker: { color: colors.accent, fontSize: typography.xs, fontWeight: "800", letterSpacing: 1.5 },
  title: { color: colors.ink, fontSize: typography.xxl, fontWeight: "800", lineHeight: 36 },
  description: { color: colors.muted, fontSize: typography.md, lineHeight: 24 },
  field: { gap: spacing.sm },
  label: { color: colors.ink, fontSize: typography.sm, fontWeight: "700" },
  input: { minHeight: 54, borderWidth: 1, borderColor: colors.border, borderRadius: radius.md, paddingHorizontal: spacing.md, color: colors.ink, backgroundColor: colors.surface, fontSize: typography.md },
  passwordRow: { flexDirection: "row", alignItems: "center" },
  passwordInput: { flex: 1, paddingRight: 62 },
  showPassword: { position: "absolute", right: spacing.md, paddingVertical: spacing.sm },
  showText: { color: colors.primary, fontWeight: "700" },
  error: { color: colors.danger, backgroundColor: "#FDECEC", padding: spacing.md, borderRadius: radius.md, lineHeight: 20 },
  footnote: { color: colors.muted, fontSize: typography.xs, textAlign: "center", lineHeight: 18 },
  resetPanel: { gap: spacing.md },
  resetLink: { color: colors.primary, fontSize: typography.sm, fontWeight: "700", textAlign: "center", paddingVertical: spacing.sm },
  notice: { color: colors.primary, fontSize: typography.sm, textAlign: "center", lineHeight: 20 },
});
