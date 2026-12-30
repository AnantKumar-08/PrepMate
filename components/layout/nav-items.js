import {
  AlertTriangle,
  BarChart3,
  CalendarDays,
  ClipboardList,
  FileText,
  Layers,
  LayoutDashboard,
  NotebookPen,
  RefreshCw,
  Settings,
  Sparkles,
  Target,
  Timer,
} from "lucide-react";

export const NAV_ITEMS = [
  { label: "Dashboard", href: "/dashboard", icon: LayoutDashboard },
  { label: "My Goals", href: "/goals", icon: Target },
  { label: "Daily Planner", href: "/planner", icon: CalendarDays },
  { label: "Syllabus Manager", href: "/syllabus", icon: FileText },
  { label: "Subjects & Topics", href: "/subjects", icon: Layers },
  { label: "Mock Tests", href: "/tests", icon: ClipboardList },
  { label: "Revision Center", href: "/revision", icon: RefreshCw },
  { label: "Focus Mode", href: "/focus", icon: Timer },
  { label: "Mistake Book", href: "/mistakes", icon: AlertTriangle },
  { label: "Notes & Bookmarks", href: "/notes", icon: NotebookPen },
  { label: "Analytics", href: "/analytics", icon: BarChart3 },
  { label: "AI Study Assistant", href: "/assistant", icon: Sparkles },
];

export const SETTINGS_ITEM = { label: "Settings", href: "/settings", icon: Settings };

/** Find the nav entry for a pathname, longest prefix first. */
export function findNavItem(pathname) {
  const all = [...NAV_ITEMS, SETTINGS_ITEM];
  let match = null;
  for (const item of all) {
    if (pathname === item.href || pathname.startsWith(`${item.href}/`)) {
      if (!match || item.href.length > match.href.length) match = item;
    }
  }
  return match;
}
