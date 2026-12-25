import type { ComponentType } from "react";

import * as icons from "@/components/art/icons";
import type { MessageKey } from "@/lib/i18n";
import type { WorkspacePermission } from "@/lib/workspaces";

export type NavItem = {
  href: string;
  label: MessageKey;
  icon: ComponentType<icons.IconProps>;
  /** Hidden for members without it; the page checks again on the server. */
  permission?: WorkspacePermission;
};

export type NavSection = { label: MessageKey; items: NavItem[] };

/** The one list of app destinations: sidebar, mobile menu and page titles use it. */
export const NAV_SECTIONS: NavSection[] = [
  {
    label: "nav.sectionWork",
    items: [
      { href: "/app/dashboard", label: "nav.dashboard", icon: icons.DashboardIcon },
      { href: "/app/invoices", label: "nav.invoices", icon: icons.InvoicesIcon },
      { href: "/app/quotes", label: "nav.quotes", icon: icons.QuotesIcon },
      { href: "/app/invoices/recurring", label: "nav.recurring", icon: icons.RecurringIcon },
      { href: "/app/reminders", label: "nav.reminders", icon: icons.RemindersIcon },
      { href: "/app/clients", label: "nav.clients", icon: icons.ClientsIcon },
      { href: "/app/invoices/templates", label: "nav.templates", icon: icons.TemplatesIcon },
      { href: "/app/receipts", label: "nav.receipts", icon: icons.ReceiptsIcon },
      { href: "/app/expenses", label: "nav.expenses", icon: icons.ExpensesIcon },
      { href: "/app/assistant", label: "nav.assistant", icon: icons.AssistantIcon },
      { href: "/app/ai-invoice", label: "nav.aiGenerator", icon: icons.GeneratorIcon, permission: "write" },
    ],
  },
  {
    label: "nav.sectionReports",
    items: [
      { href: "/app/reports", label: "nav.reports", icon: icons.ReportsIcon },
      { href: "/app/insight", label: "nav.aiInsights", icon: icons.InsightsIcon },
    ],
  },
  {
    label: "nav.sectionSettings",
    items: [
      { href: "/app/settings/workspace", label: "nav.workspaceSettings", icon: icons.WorkspaceIcon, permission: "manage_workspace" },
      { href: "/app/workspaces", label: "nav.team", icon: icons.TeamIcon },
      { href: "/app/settings/branding", label: "nav.branding", icon: icons.BrandingIcon },
      { href: "/app/settings/api", label: "nav.api", icon: icons.KeysIcon, permission: "manage_workspace" },
      { href: "/app/settings/webhooks", label: "nav.webhooks", icon: icons.WebhooksIcon, permission: "manage_workspace" },
      { href: "/app/profile", label: "nav.profile", icon: icons.AccountIcon },
      { href: "/app/settings/theme", label: "nav.theme", icon: icons.ThemeIcon },
      { href: "/app/settings/language", label: "nav.language", icon: icons.LanguageIcon },
    ],
  },
];

/** Shown in the bottom bar on phones, next to the full menu. */
export const MOBILE_TABS: NavItem[] = [
  { href: "/app/dashboard", label: "nav.dashboard", icon: icons.DashboardIcon },
  { href: "/app/invoices", label: "nav.invoices", icon: icons.InvoicesIcon },
  { href: "/app/clients", label: "nav.clients", icon: icons.ClientsIcon },
];

/** The deepest matching destination, so /app/invoices/templates does not also light up /app/invoices. */
export const activeHref = (pathname: string, items: NavItem[]): string | undefined =>
  items
    .map((item) => item.href)
    .filter((href) => pathname === href || pathname.startsWith(`${href}/`))
    .sort((left, right) => right.length - left.length)[0];
