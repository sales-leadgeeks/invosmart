"use client";

import { usePathname, useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";

import { useTranslation } from "@/lib/i18n";

const GIVE_UP_MS = 15_000;

/**
 * A bar at the top from the click on a link until the next page is there. A
 * loading.tsx would do this too, but then every link on the screen makes the
 * server start that page in advance, and a missing document answers 200.
 */
export function NavigationProgress() {
  const { t } = useTranslation();
  const here = `${usePathname()}?${useSearchParams()}`;
  /** The page a link was followed on. Loading ends when that is no longer where we are. */
  const [from, setFrom] = useState<string | null>(null);
  const loading = from === here;

  useEffect(() => {
    const onClick = ({ target, defaultPrevented }: MouseEvent) => {
      // Next.js prevents the default of links it follows itself. Others open a tab, a file or a whole new page.
      const link = defaultPrevented && target instanceof Element ? target.closest("a") : null;
      if (link && link.href.split("#")[0] !== window.location.href.split("#")[0]) setFrom(here);
    };
    document.addEventListener("click", onClick);
    return () => document.removeEventListener("click", onClick);
  }, [here]);

  useEffect(() => {
    if (!loading) return;
    // The link led back here, or the page never came.
    const timer = window.setTimeout(() => setFrom(null), GIVE_UP_MS);
    return () => window.clearTimeout(timer);
  }, [loading]);

  return (
    <div role="status" className="fixed inset-x-0 top-0 z-50">
      {loading ? (
        <>
          <span className="sr-only">{t("common.loading")}</span>
          <div className="h-0.5 animate-[appear_1ms_150ms_backwards] overflow-hidden">
            <div className="h-full w-1/3 animate-[progress_1s_ease-in-out_infinite] bg-primary-ink motion-reduce:w-full" />
          </div>
        </>
      ) : null}
    </div>
  );
}
