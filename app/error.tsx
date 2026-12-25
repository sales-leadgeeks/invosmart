"use client";

import { PageError, type PageErrorProps } from "@/components/layout/PageError";
import { SheetPage } from "@/components/layout/SheetPage";
import { useTranslation } from "@/lib/i18n";

/** Pages outside the app shell: public, sign-in and shared documents. */
export default function PublicError(props: PageErrorProps) {
  const { t } = useTranslation();
  return (
    <SheetPage bare wide>
      <PageError {...props} home={{ href: "/", label: t("crash.home") }} />
    </SheetPage>
  );
}
