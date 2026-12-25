"use client";

import { useLayoutEffect, useRef } from "react";

/** Inside the current entry of a row that scrolls sideways: brings it into the visible part. The page itself stays where it is. */
export function InView() {
  const ref = useRef<HTMLSpanElement>(null);
  useLayoutEffect(() => {
    const entry = ref.current?.parentElement;
    const row = entry?.parentElement;
    if (!entry || !row || row.scrollWidth <= row.clientWidth) return;
    const box = entry.getBoundingClientRect();
    row.scrollLeft += box.left - row.getBoundingClientRect().left - (row.clientWidth - box.width) / 2;
  }, []);
  return <span ref={ref} hidden />;
}
