/**
 * The only numbers of the motion system (docs/DESIGN.md). tailwind.config.ts
 * makes `duration-*` and `ease-*` of them; scripts import them.
 */
export const DURATION = {
  /** Press, hover, focus. */
  feedback: 110,
  /** A slip that closes. */
  leave: 130,
  /** A slip that opens, a mark that fills, the paper of the next page. */
  state: 200,
  /** Rows that change places, something that travels to its next page. */
  layout: 320,
  /** The original that is torn off. */
  signature: 860,
  /** Before the loading line shows, so quick pages do not flash. */
  patience: 150,
  /** One stroke of the loading line. */
  loading: 1_000,
} as const;

/** A spring with little bounce: stiffness 320, damping 30, mass 1. */
const spring = "linear(0, 0.036 4%, 0.128 8%, 0.387 17%, 0.64 26%, 0.832 35%, 0.946 44%, 1.002 54%, 1.017 65%, 1.012 77%, 1.002 90%, 1)";

export const EASING = {
  /** Arriving. */
  settle: "cubic-bezier(0.2, 0.8, 0.2, 1)",
  /** Leaving. */
  leave: "cubic-bezier(0.5, 0, 0.9, 0.4)",
  /** Rows and marks that settle into place. */
  spring,
} as const;

/** The spring where the browser knows it (Safari from 17.2). An animation with an easing it does not know throws. */
export const springOrSettle = (): string => (typeof CSS !== "undefined" && CSS.supports?.("transition-timing-function", spring) ? spring : EASING.settle);

/** False when the reader asked for less motion, and where nothing can move (tests, old browsers). */
export const mayMove = (): boolean =>
  typeof window !== "undefined" &&
  typeof window.matchMedia === "function" &&
  typeof Element.prototype.animate === "function" &&
  window.matchMedia("(prefers-reduced-motion: no-preference)").matches;
