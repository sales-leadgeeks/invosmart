import type { CSSProperties } from "react";

/**
 * The one small move of a part of a drawing. The part gets the class `mv`; it
 * moves while the `moves` around it is hovered or focused, or has `data-play`
 * (app/globals.css). `delay` staggers parts that move together.
 */
export const move = (to: string, { origin, delay }: { origin?: string; delay?: number } = {}) =>
  ({ className: "mv", style: { "--m": to, ...(origin ? { "--o": origin } : {}), ...(delay ? { "--d": `${delay}ms` } : {}) } as CSSProperties });
