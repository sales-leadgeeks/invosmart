import type { NextRequest } from "next/server";
import { headers } from "next/headers";

import { Notice } from "@/components/ui/Card";
import { getI18n } from "@/lib/i18n/server";
import { rateLimit } from "@/lib/rate-limit";

/** Counts a visit to a page behind a signed link. What to show instead when there were too many, else null. */
export const sharedPageLimit = async () => {
  if (!(await rateLimit({ headers: await headers() } as NextRequest, "share-page"))) return null;
  const { t } = await getI18n();
  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-xl flex-col justify-center px-4 py-10">
      <Notice tone="warning">{t("errors.RATE_LIMITED")}</Notice>
    </main>
  );
};
