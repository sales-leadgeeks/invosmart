"use client";

import { Check, ChevronsUpDown, Plus, X } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { signOut } from "next-auth/react";
import { useEffect, useRef, useState, type ReactNode } from "react";

import { MenuIcon } from "@/components/art/icons";
import { Leaves, useLeaving } from "@/components/motion/Leaves";
import { Travel } from "@/components/motion/Travel";
import { NotificationBell } from "@/components/notifications/NotificationBell";
import { Button, ButtonLink } from "@/components/ui/Button";
import { menuItemClass, Popover } from "@/components/ui/Popover";
import { useModalDialog } from "@/components/ui/useModalDialog";
import { cn } from "@/lib/cn";
import { useTranslation } from "@/lib/i18n";
import { SHEET_ID } from "@/lib/motion/tear";
import { showWithin } from "@/lib/scroll";

import { activeHref, MOBILE_TABS, NAV_SECTIONS, type NavItem } from "./navigation";
import { NavigationProgress } from "./NavigationProgress";
import { isLivingSurface, paperOf } from "./paper";
import { useSwitchWorkspace } from "./useSwitchWorkspace";
import { useWorkspace } from "./WorkspaceContext";

const useVisibleSections = () => {
  const { can } = useWorkspace();
  const visible = ({ permission }: NavItem) => !permission || can(permission);
  return NAV_SECTIONS.map((section) => ({ ...section, items: section.items.filter(visible) })).filter(
    (section) => section.items.length > 0,
  );
};

const NavigationLinks = ({ onNavigate, marker }: { onNavigate?: () => void; marker: string }) => {
  const { t } = useTranslation();
  const pathname = usePathname();
  const sections = useVisibleSections();
  const current = activeHref(pathname, sections.flatMap((section) => section.items));
  const living = isLivingSurface(pathname) && marker === "marker";
  const currentLink = useRef<HTMLAnchorElement>(null);

  // The list is longer than a small screen.
  useEffect(() => {
    const box = currentLink.current?.closest<HTMLElement>("[data-scrolls]");
    if (box) showWithin(box, currentLink.current!);
  }, [current]);

  return (
    <nav aria-label={t("nav.mainNavigation")} className="flex flex-col gap-4">
      {sections.map((section) => (
        <div key={section.label} className={living ? "pt-1" : "border-t border-line pt-2"}>
          <p className="type-label mb-0.5">{t(section.label)}</p>
          <ul>
            {section.items.map(({ href, label, icon: Icon }) => (
              <li key={href}>
                <Link
                  ref={href === current ? currentLink : undefined}
                  href={href}
                  onClick={onNavigate}
                  aria-current={href === current ? "page" : undefined}
                  className={cn("moves relative flex items-center gap-2.5 text-sm focus-visible:outline-offset-0 aria-[current=page]:font-bold", living ? "isolate min-h-9 rounded-xl" : "min-h-8 rounded-sm")}
                >
                  {href !== current ? null : living ? (
                    <span aria-hidden className="ls-card absolute! -inset-x-2 inset-y-0 -z-10 [--r:12px]" />
                  ) : (
                    <Travel name={marker} fit="bar" className="absolute inset-y-1 -left-5 w-1 bg-primary-ink" />
                  )}
                  <Icon className="text-primary-ink" />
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
  const switchTo = useSwitchWorkspace();
  const living = isLivingSurface(usePathname());
  return (
    <Popover
      label={t("nav.switchWorkspaceFrom", { name: workspace?.name ?? t("nav.noWorkspace") })}
      align="start"
      triggerClassName={cn(
        "w-full min-w-0 max-w-full justify-between max-lg:w-auto max-lg:justify-start max-lg:px-0",
        // On a phone the bar itself is the raised card.
        living ? "ls-card pill justify-between! max-lg:justify-start! max-lg:bg-none! max-lg:px-0! max-lg:shadow-none! lg:px-4!" : "border border-edge px-3 max-lg:border-transparent",
      )}
      trigger={
        <>
          <span className="truncate text-base font-bold">{workspace?.name ?? t("nav.noWorkspace")}</span>
          <ChevronsUpDown className="size-4 shrink-0 text-primary-ink" aria-hidden />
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
  const living = isLivingSurface(usePathname());
  const initial = (user.name || user.email || "?").trim().charAt(0).toUpperCase();
  return (
    <Popover
      label={t("nav.accountMenu")}
      trigger={
        <span aria-hidden className={cn("rounded-full text-xs font-bold", living ? "ls-icon size-9! rounded-full!" : "flex size-7 items-center justify-center border border-primary-ink text-primary-ink")}>
          {initial}
        </span>
      }
    >
      {(close) => (
        <>
          <div className="border-b border-line px-3 pb-2.5 pt-1.5">
            <p className="truncate font-semibold">{user.name}</p>
            <p className="type-label truncate">{user.email}</p>
          </div>
          <div className="pt-1">
            <Link href="/app/profile" onClick={close} className={menuItemClass}>
              {t("nav.profile")}
            </Link>
            <Link href="/app/help" onClick={close} className={menuItemClass}>
              {t("nav.help")}
            </Link>
            {isPlatformAdmin ? (
              <Link href="/app/admin" onClick={close} className={menuItemClass}>
                {t("nav.platformAdmin")}
              </Link>
            ) : null}
            <button type="button" className={menuItemClass} onClick={() => void signOut({ callbackUrl: "/auth/login" })}>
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
  const living = isLivingSurface(pathname);
  const tabs = MOBILE_TABS.filter(({ permission }) => !permission || can(permission));
  const current = activeHref(pathname, tabs);
  const tabClass = "moves relative isolate flex min-h-14 flex-1 flex-col items-center justify-center gap-0.5 text-xs font-medium aria-[current=page]:font-bold";
  return (
    <nav aria-label={t("nav.quickNavigation")} className={cn(
        "z-30 flex lg:hidden",
        living
          ? "ls-card fixed! inset-x-3 bottom-[max(0.75rem,env(safe-area-inset-bottom))] px-2 [--r:22px]"
          : "fixed inset-x-0 bottom-0 border-t border-edge bg-bg pb-[env(safe-area-inset-bottom)] transition-colors duration-small",
      )}>
      {tabs.map(({ href, label, icon: Icon }) => (
        <Link key={href} href={href} aria-current={href === current ? "page" : undefined} className={tabClass}>
          {href !== current ? null : living ? (
            <span aria-hidden className="ls-well absolute inset-x-1 inset-y-1.5 -z-10" />
          ) : (
            <Travel name="tab" fit="bar" className="absolute inset-x-3 -top-px h-[3px] bg-primary-ink" />
          )}
          <Icon />
          {t(label)}
        </Link>
      ))}
      <button type="button" onClick={onOpenMenu} className={tabClass}>
        <MenuIcon />
        {t("nav.menu")}
      </button>
    </nav>
  );
};

/** Full menu on phones and tablets: a native modal dialog, so focus stays inside. */
const MobileMenu = ({ onClose }: { onClose: () => void }) => {
  const { t } = useTranslation();
  const leaving = useLeaving();
  const ref = useModalDialog(!leaving);
  // On a wide window the menu is beside the page. A dialog that nobody sees would still hold it.
  useEffect(() => {
    const wide = window.matchMedia("(min-width: 1024px)");
    const onChange = () => wide.matches && onClose();
    // It can have become wide while the menu was opening.
    onChange();
    wide.addEventListener("change", onChange);
    return () => wide.removeEventListener("change", onChange);
  }, [onClose]);
  return (
    <dialog
      ref={ref}
      aria-label={t("nav.mainNavigation")}
      onCancel={onClose}
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
      data-scrolls
      data-from="side"
      data-leaving={leaving || undefined}
      className="slip opens m-0 h-dvh max-h-none w-72 max-w-[85vw] p-0 lg:hidden"
    >
      <div className="flex min-h-full flex-col gap-3 px-5 py-3">
        <div className="flex items-center justify-between">
          <span className="text-lg font-bold">InvoSmart</span>
          <Button variant="ghost" size="sm" onClick={onClose} aria-label={t("nav.closeMenu")} className="-mr-2 px-2! no-underline!">
            <X className="size-5" aria-hidden />
          </Button>
        </div>
        <NavigationLinks onNavigate={onClose} marker="menu-marker" />
      </div>
    </dialog>
  );
};

/**
 * Stands between <main> and the page that is streamed into it. When a part of
 * the page arrives late, React starts the element around it again; it can do
 * that with a component, but it cannot take over the same <main> twice
 * (hydration error 418, about one load in a hundred).
 */
const Page = ({ children }: { children: ReactNode }) => children;

export function AppShell({ children }: { children: ReactNode }) {
  const { t } = useTranslation();
  const { can } = useWorkspace();
  const pathname = usePathname();
  const living = isLivingSurface(pathname);
  const [menuOpen, setMenuOpen] = useState(false);

  useEffect(() => {
    document.body.style.overflow = menuOpen ? "hidden" : "";
    return () => {
      document.body.style.overflow = "";
    };
  }, [menuOpen]);

  return (
    <div data-paper={paperOf(pathname)} className={cn("min-h-dvh lg:grid lg:grid-cols-[14.5rem_minmax(0,1fr)]", living && "ls-ground")}>
      <NavigationProgress />
      <a href="#main" className="sr-only focus:not-sr-only focus:fixed focus:left-3 focus:top-3 focus:z-50 focus:bg-primary-fill focus:px-4 focus:py-2 focus:text-on-primary">
        {t("nav.skipToContent")}
      </a>
      {/* The stub: what stays bound when a sheet is torn off. On phones it is the strip at the top. */}
      <aside
        className={cn(
          "sticky z-30 flex h-14 items-center gap-1.5 px-5 sm:px-8 lg:top-0 lg:h-dvh lg:flex-col lg:items-stretch lg:gap-4 lg:px-5 lg:pt-5",
          living ? "isolate max-lg:top-3 max-lg:mx-3 max-lg:px-4!" : "top-0 bg-bg transition-colors duration-small",
        )}
      >
        {living ? <span aria-hidden className="ls-card absolute! inset-0 -z-10 [--r:20px] lg:hidden" /> : null}
        <Link href="/app/dashboard" className="text-lg font-bold max-lg:hidden">
          InvoSmart
        </Link>
        <div className="min-w-0 max-lg:flex-1">
          <WorkspaceSwitcher />
        </div>
        <div className="flex shrink-0 items-center gap-1 lg:-mr-2">
          {can("write") ? (
            living ? (
              <Link href="/app/invoices/new" className="ls-card pill max-sm:w-10 max-sm:px-0! lg:flex-1 lg:px-3!">
                <Plus className="size-4 sm:hidden" aria-hidden />
                <span className="max-sm:sr-only">{t("nav.newInvoice")}</span>
              </Link>
            ) : (
              <ButtonLink href="/app/invoices/new" variant="secondary" className="max-sm:w-10 max-sm:px-0! lg:flex-1 lg:px-3!">
                <Plus className="size-4 sm:hidden" aria-hidden />
                <span className="max-sm:sr-only">{t("nav.newInvoice")}</span>
              </ButtonLink>
            )
          ) : null}
          <NotificationBell />
          <AccountMenu />
        </div>
        <div data-scrolls className="-mx-5 min-h-0 flex-1 overflow-y-auto px-5 pb-6 max-lg:hidden">
          <NavigationLinks marker="marker" />
        </div>
        {living ? null : (
          <>
            <span aria-hidden className="perforated-y absolute inset-y-0 -right-[1.5px] max-lg:hidden" />
            <span aria-hidden className="perforated-x absolute inset-x-0 -bottom-[1.5px] lg:hidden" />
          </>
        )}
      </aside>
      <div id={SHEET_ID} className="min-w-0">
        <main id="main" tabIndex={-1} className="w-full max-w-[78.75rem] px-5 pb-28 pt-6 focus:outline-none sm:px-8 lg:px-10 lg:pb-16 lg:pt-8">
          <Page>{children}</Page>
        </main>
      </div>
      <MobileTabs onOpenMenu={() => setMenuOpen(true)} />
      <Leaves>{menuOpen ? <MobileMenu onClose={() => setMenuOpen(false)} /> : null}</Leaves>
    </div>
  );
}
