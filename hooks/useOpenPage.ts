"use client";

import { useRouter } from "next/navigation";
import { useCallback } from "react";

/** Tells components/layout/NavigationProgress.tsx that a page was asked for without a link. */
export const PAGE_ASKED = "invosmart:page-asked";

/** Opens a page from code, with the same loading line as a link. */
export const useOpenPage = () => {
  const router = useRouter();
  return useCallback(
    (href: string) => {
      window.dispatchEvent(new Event(PAGE_ASKED));
      router.push(href);
    },
    [router],
  );
};
