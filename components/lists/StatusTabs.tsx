import Link from "next/link";

import { cn } from "@/lib/cn";

export type StatusTab = { key: string; label: string; count?: number; href: string; current: boolean };

/**
 * Filters of which one is always active, as links, optionally with counts.
 * They are not prefetched: every page behind them is dynamic, and a second click
 * while a prefetch is under way can leave Next.js 15.5 on the previous page.
 */
export const StatusTabs = ({ label, tabs }: { label: string; tabs: StatusTab[] }) => (
  <nav aria-label={label} className="flex gap-1 overflow-x-auto border-b border-line px-2 sm:px-3">
    {tabs.map(({ key, label: text, count, href, current }) => (
      <Link
        key={key}
        href={href}
        prefetch={false}
        scroll={false}
        aria-current={current ? "page" : undefined}
        className={cn(
          "-mb-px inline-flex min-h-11 items-center gap-2 whitespace-nowrap border-b-2 px-2.5 text-sm font-medium",
          current ? "border-primary-ink text-text" : "border-transparent text-muted hover:text-text",
        )}
      >
        {text}
        {count === undefined ? null : <span className="rounded-full bg-overlay/10 px-1.5 text-xs tabular-nums">{count}</span>}
      </Link>
    ))}
  </nav>
);
