"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";

const EVERY_MS = 4_000;
const FOR_MS = 2 * 60_000;

/**
 * Reloads the page's data for two minutes. Shown while a payment waits for the
 * provider's confirmation; once the page renders without it, it stops.
 */
export function AutoRefresh() {
  const router = useRouter();
  useEffect(() => {
    const timer = window.setInterval(() => {
      if (document.visibilityState === "visible") router.refresh();
    }, EVERY_MS);
    const stop = window.setTimeout(() => window.clearInterval(timer), FOR_MS);
    return () => {
      window.clearInterval(timer);
      window.clearTimeout(stop);
    };
  }, [router]);
  return null;
}
