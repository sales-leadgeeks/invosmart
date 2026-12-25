import { DURATION, EASING, mayMove, springOrSettle } from "./tokens";

export type Box = Pick<DOMRect, "left" | "top" | "width" | "height">;

/** What passes over something else must not show it through. */
const OPAQUE = { backgroundColor: "rgb(var(--color-bg))" };

/** "text" keeps the shape of letters, "bar" stretches to the new width. */
export type Fit = "text" | "bar";

/**
 * Shows an element that is already in its new place coming from `from`. Only the
 * transform changes, so nothing else moves and nothing is blocked. An element
 * that is still moving starts from where it is, because its box says so.
 */
export const moveFrom = (element: HTMLElement, from: Box, fit: Fit): void => {
  if (!mayMove()) return;
  const to = element.getBoundingClientRect();
  if (to.width === 0 || to.height === 0) return;
  const scaleX = fit === "text" ? from.height / to.height : from.width / to.width;
  const scaleY = fit === "text" ? scaleX : 1;
  const [x, y] = [from.left - to.left, from.top - to.top];
  if (Math.abs(x) < 1 && Math.abs(y) < 1 && Math.abs(scaleX - 1) < 0.01) return;
  const base = { transformOrigin: "0 0", ...(fit === "text" ? OPAQUE : {}) };
  element.animate([{ ...base, transform: `translate(${x}px, ${y}px) scale(${scaleX}, ${scaleY})` }, { ...base, transform: "none" }], {
    duration: DURATION.layout,
    easing: EASING.settle,
  });
};

/** Shows a row that moved `distance` pixels down coming from its old place. */
export const slideFrom = (element: HTMLElement, distance: number): void => {
  if (!mayMove() || Math.abs(distance) < 1) return;
  element.getAnimations().forEach((animation) => animation.cancel());
  element.animate([{ ...OPAQUE, transform: `translateY(${-distance}px)` }, { ...OPAQUE, transform: "none" }], { duration: DURATION.layout, easing: springOrSettle() });
};
