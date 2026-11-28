import {
  Activity, Award, BookOpen, CalendarDays, CheckCircle2, FileText, GraduationCap,
  Home, MessageSquare, MoreHorizontal, School, UserRound, Users, Wallet,
} from "lucide-react-native";

const iconSet = {
  activity: Activity, award: Award, book: BookOpen, calendar: CalendarDays,
  check: CheckCircle2, file: FileText, graduation: GraduationCap, home: Home,
  message: MessageSquare, more: MoreHorizontal, school: School, user: UserRound,
  users: Users, wallet: Wallet,
};

export function MobileIcon({ name, size = 18, color = "#778196", strokeWidth = 1.9 }) {
  const Icon = iconSet[name] || Activity;
  return <Icon size={size} color={color} strokeWidth={strokeWidth} />;
}
