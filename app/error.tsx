"use client";

import { PageError, type PageErrorProps } from "@/components/layout/PageError";
import { useTranslation } from "@/lib/i18n";

/** Pages outside the app shell: public, sign-in and shared documents. */
export default function PublicError(props: PageErrorProps) {
  const { t } = useTranslation();
  return (
    <main className="flex min-h-dvh items-center px-4 py-10">
      <PageError {...props} home={{ href: "/", label: t("crash.home") }} />
    </main>
  );
}
