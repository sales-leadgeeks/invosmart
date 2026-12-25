"use client";

import { useEffect, useRef, type ComponentProps } from "react";

import { DURATION, mayMove } from "@/lib/motion/tokens";

/** There and back, with a moment to look at it. */
const PLAY_MS = DURATION.large * 3;

/**
 * A list of `moves` cards. Where nothing can hover, each card makes its move
 * once, when it comes into view. Everywhere else CSS does it.
 */
export function PlayInView(props: ComponentProps<"ul">) {
  const ref = useRef<HTMLUListElement>(null);
  useEffect(() => {
    if (!mayMove() || window.matchMedia("(hover: hover)").matches || typeof IntersectionObserver !== "function") return;
    const timers: number[] = [];
    const observer = new IntersectionObserver(
      (entries) => {
        for (const { isIntersecting, target } of entries) {
          if (!isIntersecting) continue;
          observer.unobserve(target);
          (target as HTMLElement).dataset.play = "";
          timers.push(window.setTimeout(() => delete (target as HTMLElement).dataset.play, PLAY_MS));
        }
      },
      { threshold: 0.7 },
    );
    ref.current?.querySelectorAll(".moves").forEach((card) => observer.observe(card));
    return () => {
      observer.disconnect();
      timers.forEach((timer) => window.clearTimeout(timer));
    };
  }, []);
  return <ul ref={ref} {...props} />;
}
