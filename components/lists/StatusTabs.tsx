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
  <nav aria-label={label} className="ls-well flex w-fit max-w-full gap-1 overflow-x-auto p-1.5 [--r:32px]">
    {tabs.map(({ key, label: text, count, href, current }) => (
      <Link
        key={key}
        href={href}
        prefetch={false}
        scroll={false}
        aria-current={current ? "page" : undefined}
        className={cn("relative isolate inline-flex min-h-9 items-center gap-1.5 whitespace-nowrap rounded-full px-4 focus-visible:-outline-offset-2", current ? "font-bold" : "text-muted hover:text-text")}
      >
        {text}
        {count === undefined ? null : <span className="type-label tabular-nums">{count}</span>}
        {current ? (
          <>
            <InView />
            <Travel name={`tab:${label}`} fit="bar" className="ls-card pill absolute! inset-0 -z-10" />
          </>
        ) : null}
      </Link>
    ))}
  </nav>
);
