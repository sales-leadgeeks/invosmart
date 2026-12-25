"use client";

import { useLayoutEffect, useRef, type ComponentProps } from "react";

import { slideFrom } from "@/lib/motion/move";

/** The share of the rows that has to be known already. */
const MOSTLY = 0.6;
/** A row that is this much taller than another would hide it on the way. */
const MUCH_TALLER = 1.5;

/**
 * A <tbody> whose rows move to their new place when a sort or a filter changes
 * the list. Mark each with `data-row`. Rows that were not there before are simply
 * there; when most of them are new there is nothing to follow, so nothing moves.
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
    let kept = 0;
    for (const row of body.querySelectorAll<HTMLElement>("tr[data-row]")) {
      const key = row.dataset.row!;
      const place = row.offsetTop - body.offsetTop;
      const before = places.current.get(key);
      // A row that is still on its way continues from where it is.
      const onTheWay = row.getBoundingClientRect().top - top - place;
      if (before !== undefined) kept += 1;
      if (before !== undefined && before !== place) moved.push([row, place - before - onTheWay]);
      next.set(key, place);
    }
    // The same list in the same order has only been laid out again, for example in a wider window.
    const changed = [...next.keys()].join() !== [...places.current.keys()].join();
    const heights = moved.map(([row]) => row.offsetHeight);
    const even = Math.max(...heights) <= Math.min(...heights) * MUCH_TALLER;
    if (changed && even && kept >= next.size * MOSTLY) moved.forEach(([row, distance]) => slideFrom(row, distance));
    places.current = next;
  });

  return <tbody {...props} ref={ref} />;
}
