import type { NextRequest } from "next/server";
import { headers } from "next/headers";

import { SheetPage } from "@/components/layout/SheetPage";
import { Notice } from "@/components/ui/Section";
import { getI18n } from "@/lib/i18n/server";
import { rateLimit } from "@/lib/rate-limit";

/** Counts a visit to a page behind a signed link. What to show instead when there were too many, else null. */
export const sharedPageLimit = async () => {
  if (!(await rateLimit({ headers: await headers() } as NextRequest, "share-page"))) return null;
  const { t } = await getI18n();
  return (
    <SheetPage>
      <Notice tone="warning">{t("errors.RATE_LIMITED")}</Notice>
    </SheetPage>
  );
};
