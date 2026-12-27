import {
  BookOpen,
  Briefcase,
  Calendar,
  CalendarClock,
  ChartColumn,
  Dumbbell,
  FolderKanban,
  GraduationCap,
  Languages,
  LayoutDashboard,
  Target,
  Waves,
  type LucideIcon,
} from "lucide-react";

export type NavItem = {
  to:
    | "/"
    | "/planner"
    | "/calendar"
    | "/academics"
    | "/career"
    | "/projects"
    | "/swimming"
    | "/fitness"
    | "/faith"
    | "/languages"
    | "/goals"
    | "/analytics";
  label: string;
  short?: string;
  icon: LucideIcon;
};

export const MAIN_NAV: NavItem[] = [
  { to: "/", label: "Command Centre", short: "Command", icon: LayoutDashboard },
  { to: "/planner", label: "Planner", icon: CalendarClock },
  { to: "/calendar", label: "Calendar", icon: Calendar },
  { to: "/academics", label: "Academics", icon: GraduationCap },
  { to: "/career", label: "Career", icon: Briefcase },
  { to: "/projects", label: "Projects", icon: FolderKanban },
  { to: "/swimming", label: "Swimming", icon: Waves },
  { to: "/fitness", label: "Fitness", icon: Dumbbell },
  { to: "/faith", label: "Faith", icon: BookOpen },
  { to: "/languages", label: "Languages", icon: Languages },
  { to: "/goals", label: "Goals", icon: Target },
  { to: "/analytics", label: "Analytics", icon: ChartColumn },
];

export const MOBILE_TABS = [MAIN_NAV[0], MAIN_NAV[1], MAIN_NAV[2], MAIN_NAV[10]] as const;

export const MORE_NAV = MAIN_NAV.filter((item) => !MOBILE_TABS.some((tab) => tab.to === item.to));
