"use client";

import { usePathname, useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";

import { PAGE_ASKED } from "@/hooks/useOpenPage";
import { useTranslation } from "@/lib/i18n";

const GIVE_UP_MS = 15_000;

/** The line itself, also for a list that is being searched or filtered. */
export const LoadingLine = () => <div aria-hidden className="loading-line pointer-events-none fixed inset-x-0 top-0 z-50" />;

/**
 * A line of ink at the top from the click on a link until the next page is there. A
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
    const onAsked = () => setFrom(here);
    document.addEventListener("click", onClick);
    window.addEventListener(PAGE_ASKED, onAsked);
    return () => {
      document.removeEventListener("click", onClick);
      window.removeEventListener(PAGE_ASKED, onAsked);
    };
  }, [here]);

  useEffect(() => {
    if (!loading) return;
    // The link led back here, or the page never came.
    const timer = window.setTimeout(() => setFrom(null), GIVE_UP_MS);
    return () => window.clearTimeout(timer);
  }, [loading]);

  return (
    <div role="status" className="fixed">
      {loading ? (
        <>
          <span className="sr-only">{t("common.loading")}</span>
          <LoadingLine />
        </>
      ) : null}
    </div>
  );
}
