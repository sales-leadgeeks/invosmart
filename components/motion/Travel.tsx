"use client";

import { useLayoutEffect, useRef, type ReactNode } from "react";

import { moveFrom, type Box } from "@/lib/motion/move";

/** Where something was when it left the page, until the same thing turns up again. */
const left = new Map<string, { box: Box; at: number }>();
/** The new page replaces the old one in the same moment; anything older is a coincidence. */
const SAME_MOMENT_MS = 400;

type TravelProps = {
  /** The same on both pages, for example "invoice:" and its id. */
  name: string;
  fit?: "text" | "bar";
  className?: string;
  children?: ReactNode;
};

/** Something that is on this page and on the next: it travels to its new place instead of jumping. */
export function Travel({ name, fit = "text", className, children }: TravelProps) {
  const ref = useRef<HTMLSpanElement>(null);
  useLayoutEffect(() => {
    const element = ref.current;
    if (!element) return;
    const before = left.get(name);
    left.delete(name);
    if (before && performance.now() - before.at < SAME_MOMENT_MS) moveFrom(element, before.box, { fit });
    return () => {
      left.set(name, { box: element.getBoundingClientRect(), at: performance.now() });
    };
  }, [fit, name]);
  return (
    <span ref={ref} aria-hidden={children === undefined || undefined} className={className}>
      {children}
    </span>
  );
}
