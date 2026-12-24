"use client";

import { Check, ChevronsUpDown, CircleHelp, LogOut, Menu, Plus, ShieldCheck, UserRound, X } from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { signOut } from "next-auth/react";
import { useEffect, useState, type ReactNode } from "react";

import { NotificationBell } from "@/components/notifications/NotificationBell";
import { Button, ButtonLink } from "@/components/ui/Button";
import { menuItemClass, Popover } from "@/components/ui/Popover";
import { useToast } from "@/context/ToastContext";
import { cn } from "@/lib/cn";
import { useTranslation } from "@/lib/i18n";
import { csrfFetch } from "@/lib/security/csrf-client";

import { activeHref, MOBILE_TABS, NAV_SECTIONS, type NavItem } from "./navigation";
import { useWorkspace } from "./WorkspaceContext";

const useVisibleSections = () => {
  const { can } = useWorkspace();
  const visible = ({ permission }: NavItem) => !permission || can(permission);
  return NAV_SECTIONS.map((section) => ({ ...section, items: section.items.filter(visible) })).filter(
    (section) => section.items.length > 0,
  );
};

const NavigationLinks = ({ onNavigate }: { onNavigate?: () => void }) => {
  const { t } = useTranslation();
  const pathname = usePathname();
  const sections = useVisibleSections();
  const current = activeHref(pathname, sections.flatMap((section) => section.items));

  return (
    <nav aria-label={t("nav.mainNavigation")} className="flex flex-col gap-5">
      {sections.map((section) => (
        <div key={section.label}>
          <p className="mb-1 px-2.5 text-xs font-medium text-muted">{t(section.label)}</p>
          <ul className="flex flex-col gap-0.5">
            {section.items.map(({ href, label, icon: Icon }) => (
              <li key={href}>
                <Link
                  href={href}
                  onClick={onNavigate}
                  aria-current={href === current ? "page" : undefined}
                  className={cn(menuItemClass, "font-medium aria-[current=page]:bg-primary/15 aria-[current=page]:text-primary-ink")}
                >
                  <Icon className="size-4 shrink-0" aria-hidden />
                  <span className="truncate">{t(label)}</span>
                </Link>
              </li>
            ))}
          </ul>
        </div>
      ))}
    </nav>
  );
};

const WorkspaceSwitcher = () => {
  const { t } = useTranslation();
  const { workspace, workspaces } = useWorkspace();
  const { notify } = useToast();
  const router = useRouter();

  const switchTo = async (organizationId: string) => {
    const response = await csrfFetch("/api/workspaces/switch", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ organizationId }),
    }).catch(() => null);
    if (!response?.ok) {
      notify({ title: t("nav.switchWorkspaceFailed"), variant: "error" });
      return;
    }
    router.push("/app/dashboard");
    router.refresh();
  };

  return (
    <Popover
      label={t("nav.switchWorkspace")}
      align="start"
      triggerClassName="min-w-0 max-w-full border border-line bg-surface"
      trigger={
        <>
          <span className="truncate font-medium">{workspace?.name ?? t("nav.noWorkspace")}</span>
          <ChevronsUpDown className="size-4 shrink-0 text-muted" aria-hidden />
        </>
      }
    >
      {(close) => (
        <ul>
          {workspaces.map((entry) => (
            <li key={entry.id}>
              <button
                type="button"
                aria-current={entry.id === workspace?.id ? "true" : undefined}
                className={menuItemClass}
                onClick={() => {
                  close();
                  if (entry.id !== workspace?.id) void switchTo(entry.id);
                }}
              >
                <span className="min-w-0 flex-1 truncate">{entry.name}</span>
                {entry.id === workspace?.id ? <Check className="size-4 shrink-0 text-primary-ink" aria-hidden /> : null}
              </button>
            </li>
          ))}
          <li className="mt-1 border-t border-line pt-1">
            <Link href="/app/workspaces" onClick={close} className={menuItemClass}>
              <Plus className="size-4" aria-hidden />
              {t("nav.manageWorkspaces")}
            </Link>
          </li>
        </ul>
      )}
    </Popover>
  );
};

const AccountMenu = () => {
  const { t } = useTranslation();
  const { user, isPlatformAdmin } = useWorkspace();
  const initial = (user.name || user.email || "?").trim().charAt(0).toUpperCase();
  return (
    <Popover
      label={t("nav.accountMenu")}
      trigger={
        <span aria-hidden className="flex size-7 items-center justify-center rounded-full bg-primary/20 text-xs font-semibold text-primary-ink">
          {initial}
        </span>
      }
    >
      {(close) => (
        <>
          <div className="border-b border-line px-2.5 pb-2 pt-1">
            <p className="truncate text-sm font-medium">{user.name}</p>
            <p className="truncate text-xs text-muted">{user.email}</p>
          </div>
          <div className="pt-1">
            <Link href="/app/profile" onClick={close} className={menuItemClass}>
              <UserRound className="size-4" aria-hidden />
              {t("nav.profile")}
            </Link>
            <Link href="/app/help" onClick={close} className={menuItemClass}>
              <CircleHelp className="size-4" aria-hidden />
              {t("nav.help")}
            </Link>
            {isPlatformAdmin ? (
              <Link href="/app/admin" onClick={close} className={menuItemClass}>
                <ShieldCheck className="size-4" aria-hidden />
                {t("nav.platformAdmin")}
              </Link>
            ) : null}
            <button type="button" className={menuItemClass} onClick={() => void signOut({ callbackUrl: "/auth/login" })}>
              <LogOut className="size-4" aria-hidden />
              {t("common.logout")}
            </button>
          </div>
        </>
      )}
    </Popover>
  );
};

const MobileTabs = ({ onOpenMenu }: { onOpenMenu: () => void }) => {
  const { t } = useTranslation();
  const { can } = useWorkspace();
  const pathname = usePathname();
  const tabs = MOBILE_TABS.filter(({ permission }) => !permission || can(permission));
  const current = activeHref(pathname, tabs);
  const tabClass = "flex min-h-14 flex-1 flex-col items-center justify-center gap-0.5 text-xs font-medium text-muted aria-[current=page]:text-primary-ink";
  return (
    <nav aria-label={t("nav.quickNavigation")} className="fixed inset-x-0 bottom-0 z-30 flex border-t border-line bg-surface pb-[env(safe-area-inset-bottom)] lg:hidden">
      {tabs.map(({ href, label, icon: Icon }) => (
        <Link key={href} href={href} aria-current={href === current ? "page" : undefined} className={tabClass}>
          <Icon className="size-5" aria-hidden />
          {t(label)}
        </Link>
      ))}
      <button type="button" onClick={onOpenMenu} className={tabClass}>
        <Menu className="size-5" aria-hidden />
        {t("nav.menu")}
      </button>
    </nav>
  );
};

/** Full menu on phones and tablets: a native modal dialog, so focus stays inside. */
const MobileMenu = ({ onClose }: { onClose: () => void }) => {
  const { t } = useTranslation();
  return (
    <dialog
      ref={(dialog) => {
        if (dialog && !dialog.open) dialog.showModal();
      }}
      aria-label={t("nav.mainNavigation")}
      onCancel={onClose}
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
      className="m-0 h-dvh max-h-none w-72 max-w-[85vw] border-r border-line bg-surface p-0 text-text backdrop:bg-black/60 lg:hidden"
    >
      <div className="flex min-h-full flex-col gap-4 p-3">
        <div className="flex items-center justify-between pl-2.5">
          <span className="font-semibold">InvoSmart</span>
          <Button variant="ghost" size="sm" onClick={onClose} aria-label={t("nav.closeMenu")} className="px-2">
            <X className="size-5" aria-hidden />
          </Button>
        </div>
        <NavigationLinks onNavigate={onClose} />
      </div>
    </dialog>
  );
};

export function AppShell({ children }: { children: ReactNode }) {
  const { t } = useTranslation();
  const { can } = useWorkspace();
  const pathname = usePathname();
  const [menuOpen, setMenuOpen] = useState(false);

  useEffect(() => {
    document.body.style.overflow = menuOpen ? "hidden" : "";
    return () => {
      document.body.style.overflow = "";
    };
  }, [menuOpen]);

  return (
    <div className="min-h-dvh lg:grid lg:grid-cols-[15rem_minmax(0,1fr)]">
      <a href="#main" className="sr-only focus:not-sr-only focus:fixed focus:left-3 focus:top-3 focus:z-50 focus:rounded-lg focus:bg-primary-fill focus:px-4 focus:py-2 focus:text-on-primary">
        {t("nav.skipToContent")}
      </a>
      <aside className="sticky top-0 hidden h-dvh flex-col gap-4 overflow-y-auto border-r border-line bg-surface px-3 py-4 lg:flex">
        <Link href="/app/dashboard" className="px-2.5 text-lg font-semibold tracking-tight">
          InvoSmart
        </Link>
        <NavigationLinks />
      </aside>
      <div className="flex min-w-0 flex-col">
        <header className="sticky top-0 z-30 flex h-14 items-center justify-between gap-3 border-b border-line bg-bg px-4 sm:px-6">
          <div className="min-w-0 flex-1">
            <WorkspaceSwitcher />
          </div>
          <div className="flex shrink-0 items-center gap-1.5">
            {can("write") && pathname !== "/app/invoices/new" ? (
              <ButtonLink href="/app/invoices/new" size="sm" icon={<Plus className="size-4" aria-hidden />} className="max-sm:hidden">
                {t("nav.newInvoice")}
              </ButtonLink>
            ) : null}
            <NotificationBell />
            <AccountMenu />
          </div>
        </header>
        <main id="main" tabIndex={-1} className="mx-auto w-full max-w-7xl flex-1 px-4 pb-24 pt-5 focus:outline-none sm:px-6 lg:pb-10">
          {children}
        </main>
      </div>
      <MobileTabs onOpenMenu={() => setMenuOpen(true)} />
      {menuOpen ? <MobileMenu onClose={() => setMenuOpen(false)} /> : null}
    </div>
  );
}
