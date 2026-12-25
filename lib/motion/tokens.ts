/**
 * The only numbers of the motion system (docs/DESIGN.md). tailwind.config.ts
 * makes `duration-*` and `ease-*` of them; scripts import them.
 */
export const DURATION = {
  /** Press, hover, focus, and everything that closes. */
  press: 140,
  /** Menus, dialogs, messages, a mark that fills. */
  small: 220,
  /** What travels: rows, a number on its way to its page, a check that is drawn. */
  large: 400,
  /** The original that is torn off: two large moves, loosening and leaving. */
  signature: 800,
  /** Before the loading line shows, so quick pages do not flash. */
  patience: 140,
  /** One stroke of the loading line. */
  loading: 1_000,
} as const;

export const EASING = {
  /** Fast first, then settling. For everything. */
  out: "cubic-bezier(0.23, 1, 0.32, 1)",
  /** Paper that is pulled away gets faster. Only for the tear. */
  pull: "cubic-bezier(0.5, 0, 0.9, 0.4)",
} as const;

/** False when the reader asked for less motion, and where nothing can move (tests, old browsers). */
export const mayMove = (): boolean =>
  typeof window !== "undefined" &&
  typeof window.matchMedia === "function" &&
  typeof Element.prototype.animate === "function" &&
  window.matchMedia("(prefers-reduced-motion: no-preference)").matches;
