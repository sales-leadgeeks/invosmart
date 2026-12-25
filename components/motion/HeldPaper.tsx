"use client";

import { useLayoutEffect } from "react";

import { showCopy } from "@/lib/motion/tear";

/** On the page of a document: once it is issued, the draft that was held over the page leaves (lib/motion/tear.ts). */
export function HeldPaper({ issued }: { issued: boolean }) {
  useLayoutEffect(() => {
    if (issued) showCopy();
  }, [issued]);
  return null;
}
