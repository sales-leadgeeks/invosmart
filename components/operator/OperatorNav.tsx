"use client";

import { usePathname } from "next/navigation";
import { useEffect, useRef } from "react";

import { StatusTabs } from "@/components/lists/StatusTabs";
import { useTranslation, type MessageKey } from "@/lib/i18n";

const PAGES: Array<{ href: string; label: MessageKey }> = [
  { href: "/app/admin", label: "operator.nav.overview" },
  { href: "/app/admin/audit-logs", label: "operator.nav.audit" },
  { href: "/app/admin/uptime", label: "operator.nav.uptime" },
  { href: "/devtools/perf", label: "operator.nav.performance" },
  { href: "/app/admin/feature-flags", label: "operator.nav.flags" },
  { href: "/devtools/ai-tuning", label: "operator.nav.recommendations" },
  { href: "/devtools/ai-learning", label: "operator.nav.results" },
  { href: "/app/admin/experiments", label: "operator.nav.experiments" },
  { href: "/app/admin/auto-actions", label: "operator.nav.actions" },
  { href: "/devtools/ai-autonomy", label: "operator.nav.autonomy" },
  { href: "/devtools/ai-federation", label: "operator.nav.federation" },
];

export function OperatorNav() {
  const { t } = useTranslation();
  const pathname = usePathname();
  const isCurrent = (href: string) => pathname === href || (href !== "/app/admin" && pathname.startsWith(`${href}/`));
  const root = useRef<HTMLDivElement>(null);

  // On a phone the current page can be outside the visible part of the row.
  useEffect(() => {
    root.current?.querySelector("[aria-current=page]")?.scrollIntoView({ block: "nearest", inline: "center" });
  }, [pathname]);

  return (
    <div ref={root} className="-mx-4 mb-5 sm:-mx-6">
      <StatusTabs label={t("operator.navigation")} tabs={PAGES.map(({ href, label }) => ({ key: href, href, label: t(label), current: isCurrent(href) }))} />
    </div>
  );
}
