"use client";

import { useLayoutEffect, useRef, type ComponentProps } from "react";

import { slideFrom } from "@/lib/motion/move";

/**
 * A <tbody> whose rows move to their new place when the order changes. Mark each
 * with `data-row`. Rows that were not there before are simply there.
 */
export function MovingRows(props: ComponentProps<"tbody">) {
  const ref = useRef<HTMLTableSectionElement>(null);
  /** Distance from the top of the body, so scrolling in between does not count. */
  const places = useRef(new Map<string, number>());

  useLayoutEffect(() => {
    const body = ref.current;
    if (!body) return;
    const top = body.getBoundingClientRect().top;
    const next = new Map<string, number>();
    const moved: Array<[HTMLElement, number]> = [];
    for (const row of body.querySelectorAll<HTMLElement>("tr[data-row]")) {
      const key = row.dataset.row!;
      const place = row.offsetTop - body.offsetTop;
      const before = places.current.get(key);
      // A row that is still on its way continues from where it is.
      const onTheWay = row.getBoundingClientRect().top - top - place;
      if (before !== undefined && before !== place) moved.push([row, place - before - onTheWay]);
      next.set(key, place);
    }
    moved.forEach(([row, distance]) => slideFrom(row, distance));
    places.current = next;
  });

  return <tbody {...props} ref={ref} />;
}
