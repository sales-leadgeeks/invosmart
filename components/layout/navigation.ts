import {
  BarChart3,
  BellRing,
  Building2,
  CalendarClock,
  FileCheck2,
  FileText,
  Gauge,
  KeyRound,
  LayoutTemplate,
  Languages,
  LineChart,
  MessageCircleQuestion,
  Palette,
  Receipt,
  Sparkles,
  SwatchBook,
  UserRound,
  UsersRound,
  Webhook,
  Wallet,
  type LucideIcon,
} from "lucide-react";

import type { MessageKey } from "@/lib/i18n";
import type { WorkspacePermission } from "@/lib/workspaces";

export type NavItem = {
  href: string;
  label: MessageKey;
  icon: LucideIcon;
  /** Hidden for members without it; the page checks again on the server. */
  permission?: WorkspacePermission;
};

export type NavSection = { label: MessageKey; items: NavItem[] };

/** The one list of app destinations: sidebar, mobile menu and page titles use it. */
export const NAV_SECTIONS: NavSection[] = [
  {
    label: "nav.sectionWork",
    items: [
      { href: "/app/dashboard", label: "nav.dashboard", icon: Gauge },
      { href: "/app/invoices", label: "nav.invoices", icon: FileText },
      { href: "/app/quotes", label: "nav.quotes", icon: FileCheck2 },
      { href: "/app/invoices/recurring", label: "nav.recurring", icon: CalendarClock },
      { href: "/app/reminders", label: "nav.reminders", icon: BellRing },
      { href: "/app/clients", label: "nav.clients", icon: UsersRound },
      { href: "/app/invoices/templates", label: "nav.templates", icon: LayoutTemplate },
      { href: "/app/receipts", label: "nav.receipts", icon: Receipt },
      { href: "/app/expenses", label: "nav.expenses", icon: Wallet },
      { href: "/app/assistant", label: "nav.assistant", icon: MessageCircleQuestion },
      { href: "/app/ai-invoice", label: "nav.aiGenerator", icon: Sparkles, permission: "write" },
    ],
  },
  {
    label: "nav.sectionReports",
    items: [
      { href: "/app/reports", label: "nav.reports", icon: BarChart3 },
      { href: "/app/insight", label: "nav.aiInsights", icon: LineChart },
    ],
  },
  {
    label: "nav.sectionSettings",
    items: [
      { href: "/app/settings/workspace", label: "nav.workspaceSettings", icon: Building2, permission: "manage_workspace" },
      { href: "/app/workspaces", label: "nav.team", icon: UsersRound },
      { href: "/app/settings/branding", label: "nav.branding", icon: SwatchBook },
      { href: "/app/settings/api", label: "nav.api", icon: KeyRound, permission: "manage_workspace" },
      { href: "/app/settings/webhooks", label: "nav.webhooks", icon: Webhook, permission: "manage_workspace" },
      { href: "/app/profile", label: "nav.profile", icon: UserRound },
      { href: "/app/settings/theme", label: "nav.theme", icon: Palette },
      { href: "/app/settings/language", label: "nav.language", icon: Languages },
    ],
  },
];

/** Shown in the bottom bar on phones, next to the full menu. */
export const MOBILE_TABS: NavItem[] = [
  { href: "/app/dashboard", label: "nav.dashboard", icon: Gauge },
  { href: "/app/invoices", label: "nav.invoices", icon: FileText },
  { href: "/app/clients", label: "nav.clients", icon: UsersRound },
];

/** The deepest matching destination, so /app/invoices/templates does not also light up /app/invoices. */
export const activeHref = (pathname: string, items: NavItem[]): string | undefined =>
  items
    .map((item) => item.href)
    .filter((href) => pathname === href || pathname.startsWith(`${href}/`))
    .sort((left, right) => right.length - left.length)[0];
