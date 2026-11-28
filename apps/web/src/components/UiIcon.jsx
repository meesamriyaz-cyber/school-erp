import {
  Activity, Award, Bell, BookOpen, CalendarDays, CalendarRange, CheckCircle2,
  ClipboardCheck, ClipboardList, CreditCard, FileText, GraduationCap, HelpCircle,
  LayoutDashboard, Megaphone, MessageSquare, School, ShieldCheck, Users, UserCog,
  UserRound, Wallet, X, Menu, Clock3, Layers3, ScrollText,
} from "lucide-react";

const icons = {
  activity: Activity,
  award: Award,
  bell: Bell,
  book: BookOpen,
  calendar: CalendarDays,
  "calendar-range": CalendarRange,
  check: CheckCircle2,
  "clipboard-check": ClipboardCheck,
  "clipboard-list": ClipboardList,
  "credit-card": CreditCard,
  file: FileText,
  graduation: GraduationCap,
  help: HelpCircle,
  dashboard: LayoutDashboard,
  megaphone: Megaphone,
  message: MessageSquare,
  school: School,
  shield: ShieldCheck,
  users: Users,
  "user-cog": UserCog,
  user: UserRound,
  wallet: Wallet,
  close: X,
  menu: Menu,
  clock: Clock3,
  layers: Layers3,
  audit: ScrollText,
};

export function UiIcon({ name, size = 18, strokeWidth = 1.8, ...props }) {
  const Icon = icons[name] || LayoutDashboard;
  return <Icon size={size} strokeWidth={strokeWidth} aria-hidden="true" {...props} />;
}
