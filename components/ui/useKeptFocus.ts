"use client";

import { useEffect, useRef } from "react";

/**
 * A button that did its work can be gone afterwards, and the focus with it. The
 * keyboard then goes on at the content of the page, not at the top of the menu.
 */
export const useKeptFocus = (state: string) => {
  const before = useRef(state);
  useEffect(() => {
    if (before.current === state) return;
    before.current = state;
    if (!document.activeElement || document.activeElement === document.body) document.getElementById("main")?.focus({ preventScroll: true });
  }, [state]);
};
