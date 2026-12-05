import { useState } from "react";
import { Text, TouchableOpacity, View } from "react-native";
import { TeacherMessagingScreen } from "./TeacherMessagingScreen";
import { TeacherGroupMessagingScreen } from "./TeacherGroupMessagingScreen";
import { useTheme } from "../theme/ThemeProvider";
import { radius, spacing } from "../theme/tokens";

export function StaffCommunicationsScreen() {
  const { colors } = useTheme();
  const [section, setSection] = useState("private");
  return <View style={{ gap: spacing.md }}>
    <View style={{ gap: 5 }}>
      <Text style={{ color: colors.ink, fontSize: 20, fontWeight: "900" }}>School Communications</Text>
      <Text style={{ color: colors.muted, fontSize: 12, lineHeight: 18 }}>Private one-to-one messages and authorized school group conversations.</Text>
    </View>
    <View style={{ flexDirection: "row", gap: spacing.sm }}>
      {[
        { value: "private", label: "Private messages" },
        { value: "groups", label: "Groups & invitations" },
      ].map((item) => <TouchableOpacity key={item.value} onPress={() => setSection(item.value)} style={{ flex: 1, padding: 11, borderRadius: radius.md, backgroundColor: section === item.value ? colors.primary : colors.surface, borderWidth: 1, borderColor: section === item.value ? colors.primary : colors.border, alignItems: "center" }}>
        <Text style={{ color: section === item.value ? colors.white : colors.ink, fontSize: 12, fontWeight: "800" }}>{item.label}</Text>
      </TouchableOpacity>)}
    </View>
    {section === "private" ? <TeacherMessagingScreen /> : <TeacherGroupMessagingScreen />}
  </View>;
}
