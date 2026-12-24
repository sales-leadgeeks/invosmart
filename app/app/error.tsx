"use client";

import { PageError, type PageErrorProps } from "@/components/layout/PageError";
import { useTranslation } from "@/lib/i18n";

export default function AppError(props: PageErrorProps) {
  const { t } = useTranslation();
  return <PageError {...props} home={{ href: "/app/dashboard", label: t("crash.dashboard") }} />;
}
