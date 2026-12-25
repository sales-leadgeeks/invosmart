"use client";

import { useLayoutEffect } from "react";

import type { Paper } from "@/components/layout/paper";
import { showCopy } from "@/lib/motion/tear";

/** The edges of the pink and yellow copies under an original that is still being written. */
export const CopiesBehind = () => <span aria-hidden className="copies-behind pointer-events-none fixed inset-y-0 right-0 z-10 w-2 sm:w-4" />;

/**
 * Says which copy a document page is, when its address alone does not: a draft
 * is an original, an issued document is a copy. When it becomes one, the
 * original that was held over the page is torn off (lib/motion/tear.ts).
 */
export function HeldPaper({ paper }: { paper: Paper }) {
  useLayoutEffect(() => {
    if (paper === "copy") showCopy();
  }, [paper]);
  return (
    <>
      <span hidden data-paper={paper} />
      {paper === "original" ? <CopiesBehind /> : null}
    </>
  );
}
