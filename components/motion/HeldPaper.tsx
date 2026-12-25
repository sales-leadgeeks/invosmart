"use client";

import { useLayoutEffect } from "react";

import type { Paper } from "@/components/layout/paper";
import { showCopy } from "@/lib/motion/tear";

/**
 * Says which copy a document page is, when its address alone does not: a draft
 * is an original, an issued document is a copy. When it becomes one, the
 * original that was held over the page is torn off (lib/motion/tear.ts).
 */
export function HeldPaper({ paper }: { paper: Paper }) {
  useLayoutEffect(() => {
    if (paper === "copy") showCopy();
  }, [paper]);
  return <span hidden data-paper={paper} />;
}
