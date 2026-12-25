"use client";

import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";

const POLL_MS = 30_000;

/**
 * The number of unread notifications, kept current by polling while the tab is
 * visible. Serverless functions cannot hold connections open cheaply, and one
 * small request every 30 seconds is enough here. A higher number means that
 * something happened, so the page on screen is refreshed too.
 */
export const useUnread = (workspaceId: string | undefined) => {
  const router = useRouter();
  const [unread, setUnread] = useState(0);
  const known = useRef<number | null>(null);

  const set = useCallback(
    (next: number) => {
      if (known.current !== null && next > known.current) router.refresh();
      known.current = next;
      setUnread(next);
    },
    [router],
  );

  useEffect(() => {
    if (!workspaceId) return;
    known.current = null;
    let active = true;
    const load = async () => {
      if (document.visibilityState !== "visible") return;
      const response = await fetch("/api/notifications/unread").catch(() => null);
      const body = response?.ok ? ((await response.json().catch(() => null)) as { data?: { unread?: number } } | null) : null;
      if (active && typeof body?.data?.unread === "number") set(body.data.unread);
    };
    void load();
    const timer = window.setInterval(() => void load(), POLL_MS);
    const onVisible = () => void load();
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      active = false;
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [set, workspaceId]);

  return { unread, setUnread: set };
};
