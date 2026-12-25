import type { ReactNode } from "react";

/** A few small facts about one thing, on one line where there is room. Empty ones are left out. */
export const Facts = ({ items }: { items: Array<string | ReactNode> }) => (
  <p className="type-label flex flex-wrap gap-x-5">
    {items.filter(Boolean).map((item, index) => (
      <span key={index}>{item}</span>
    ))}
  </p>
);
