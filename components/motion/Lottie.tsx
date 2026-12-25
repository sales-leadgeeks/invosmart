"use client";

import type { AnimationItem } from "lottie-web";
import { useEffect, useRef } from "react";

import { cn } from "@/lib/cn";
import { mayMove } from "@/lib/motion/tokens";

/** Written by scripts/generate-lottie.mjs. Each is a file of its own, loaded when it is shown. */
const ANIMATIONS = {
  "sleeping-nota": { load: () => import("./lottie/sleeping-nota.json"), width: 240, height: 190 },
  "paid-stamp": { load: () => import("./lottie/paid-stamp.json"), width: 160, height: 176 },
} as const;

type LottieProps = {
  name: keyof typeof ANIMATIONS;
  className?: string;
};

/**
 * Plays one of our animations once and keeps its last frame, which is a
 * complete picture. The player is only loaded here, in the browser, and the box
 * has its size from the start. It decorates: the words are next to it.
 */
export function Lottie({ name, className }: LottieProps) {
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    let animation: AnimationItem | undefined;
    let gone = false;
    void Promise.all([import("lottie-web/build/player/lottie_light"), ANIMATIONS[name].load()])
      .then(([{ default: player }, { default: animationData }]) => {
        if (gone || !box.current) return;
        const moves = mayMove();
        animation = player.loadAnimation({
          container: box.current,
          renderer: "svg",
          loop: false,
          autoplay: moves,
          // The player writes into its data, and a module is shared.
          animationData: structuredClone(animationData),
        });
        if (!moves) animation.addEventListener("DOMLoaded", () => animation?.goToAndStop(animation.totalFrames - 1, true));
      })
      // Without the player the words are still there.
      .catch(() => undefined);
    return () => {
      gone = true;
      animation?.destroy();
    };
  }, [name]);

  const { width, height } = ANIMATIONS[name];
  return <div ref={box} aria-hidden className={cn("lottie", className)} style={{ aspectRatio: `${width} / ${height}` }} />;
}
