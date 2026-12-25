import Link from "next/link";
import type { ReactNode } from "react";

import { cn } from "@/lib/cn";

/** The one dark panel: what there is to do next. Its active tile is lit, and the main button of the page is below it. */
export const NextPanel = ({ title, description, mark, children, action }: { title: ReactNode; description?: ReactNode; mark: ReactNode; children?: ReactNode; action: ReactNode }) => (
  <section className="ls-night p-3 text-text">
    <header className="flex items-center gap-4 px-3 pb-4 pt-3">
      {mark}
      <div className="min-w-0">
        <h2 className="text-xl">{title}</h2>
        {description ? <p className="type-label mt-0.5">{description}</p> : null}
      </div>
    </header>
    {children}
    {action ? <div className="flex flex-wrap items-center gap-3 px-1 pb-1 pt-4">{action}</div> : null}
  </section>
);

type TileProps = { lit?: boolean; className?: string; children: ReactNode };

/** The light lies under the tile it belongs to, and can glide to another. */
export const Tile = ({ lit = false, className, children, ...rest }: TileProps & { "data-step"?: string }) => (
  <li {...rest} data-tile className={cn("relative flex min-h-17 items-center gap-4 rounded-2xl px-4 py-2.5", className)}>
    {lit ? <span data-lit aria-hidden className="is-lit absolute inset-0 -z-10 rounded-2xl" /> : null}
    {children}
  </li>
);

/** The whole tile can be clicked, and shows the focus. */
export const TileLink = ({ href, title, children }: { href: string; title?: string; children: ReactNode }) => (
  <Link
    href={href}
    title={title}
    className="block truncate text-base font-semibold after:absolute after:inset-0 after:rounded-2xl focus-visible:outline-none focus-visible:after:outline-2 focus-visible:after:outline-primary-ink"
  >
    {children}
  </Link>
);
