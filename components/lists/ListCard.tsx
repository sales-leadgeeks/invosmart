import type { ReactNode } from "react";

/** A collection: tabs, search and rows on a raised card, with two more sheets behind it (app/living-surface.css). */
export const ListCard = ({ children }: { children: ReactNode }) => (
  <div className="isolate pt-5">
    <section className="ls-card ls-stack min-w-0 p-2 sm:p-4">{children}</section>
  </div>
);
