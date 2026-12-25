import type { PointerEvent } from "react";

import { mayMove } from "./tokens";

/** The light in a colored card follows the pointer. For an `onPointerMove` around the page: the card only needs its class. */
export const followLight = ({ target, pointerType, clientX, clientY }: PointerEvent): void => {
  const card = pointerType === "mouse" && target instanceof Element ? target.closest<HTMLElement>(".ls-color") : null;
  if (!card || !mayMove()) return;
  const { left, top } = card.getBoundingClientRect();
  card.style.setProperty("--mx", `${clientX - left}px`);
  card.style.setProperty("--my", `${clientY - top}px`);
};
