import Link from "next/link";

import { Travel } from "@/components/motion/Travel";
import { cn } from "@/lib/cn";

import { InView } from "./InView";

export type StatusTab = { key: string; label: string; count?: number; href: string; current: boolean };

/**
 * Filters of which one is always active, as links, optionally with counts.
 * They are not prefetched: every page behind them is dynamic, and a second click
 * while a prefetch is under way can leave Next.js 15.5 on the previous page.
 */
export const StatusTabs = ({ label, tabs }: { label: string; tabs: StatusTab[] }) => (
  <nav aria-label={label} className="flex gap-5 overflow-x-auto border-b border-line">
    {tabs.map(({ key, label: text, count, href, current }) => (
      <Link
        key={key}
        href={href}
        prefetch={false}
        scroll={false}
        aria-current={current ? "page" : undefined}
        className={cn("relative inline-flex min-h-11 items-center gap-1.5 whitespace-nowrap focus-visible:-outline-offset-2", current ? "font-bold" : "text-muted hover:text-text")}
      >
        {text}
        {count === undefined ? null : <span className="type-label tabular-nums">{count}</span>}
        {current ? (
          <>
            <InView />
            <Travel name={`tab:${label}`} fit="bar" className="absolute inset-x-0 bottom-0 h-[3px] bg-primary-ink" />
          </>
        ) : null}
      </Link>
    ))}
  </nav>
);
