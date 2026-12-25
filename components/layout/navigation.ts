import { FileText, Gauge, UsersRound, type LucideIcon } from "lucide-react";

import type { MessageKey } from "@/lib/i18n";
import type { WorkspacePermission } from "@/lib/workspaces";

export type NavItem = {
  href: string;
  label: MessageKey;
  /** Only in the bar of phones, where the word is small. */
  icon?: LucideIcon;
  /** Hidden for members without it; the page checks again on the server. */
  permission?: WorkspacePermission;
};

export type NavSection = { label: MessageKey; items: NavItem[] };

/** The one list of app destinations: sidebar, mobile menu and page titles use it. */
export const NAV_SECTIONS: NavSection[] = [
  {
    label: "nav.sectionWork",
    items: [
      { href: "/app/dashboard", label: "nav.dashboard" },
      { href: "/app/invoices", label: "nav.invoices" },
      { href: "/app/quotes", label: "nav.quotes" },
      { href: "/app/invoices/recurring", label: "nav.recurring" },
      { href: "/app/reminders", label: "nav.reminders" },
      { href: "/app/clients", label: "nav.clients" },
      { href: "/app/invoices/templates", label: "nav.templates" },
      { href: "/app/receipts", label: "nav.receipts" },
      { href: "/app/expenses", label: "nav.expenses" },
      { href: "/app/assistant", label: "nav.assistant" },
      { href: "/app/ai-invoice", label: "nav.aiGenerator", permission: "write" },
    ],
  },
  {
    label: "nav.sectionReports",
    items: [
      { href: "/app/reports", label: "nav.reports" },
      { href: "/app/insight", label: "nav.aiInsights" },
    ],
  },
  {
    label: "nav.sectionSettings",
    items: [
      { href: "/app/settings/workspace", label: "nav.workspaceSettings", permission: "manage_workspace" },
      { href: "/app/workspaces", label: "nav.team" },
      { href: "/app/settings/branding", label: "nav.branding" },
      { href: "/app/settings/api", label: "nav.api", permission: "manage_workspace" },
      { href: "/app/settings/webhooks", label: "nav.webhooks", permission: "manage_workspace" },
      { href: "/app/profile", label: "nav.profile" },
      { href: "/app/settings/theme", label: "nav.theme" },
      { href: "/app/settings/language", label: "nav.language" },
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
