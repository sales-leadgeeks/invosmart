import type { Metadata } from "next";

import { AuthSheet } from "@/components/auth/AuthSheet";
import { ButtonLink } from "@/components/ui/Button";
import { findToken } from "@/lib/auth/tokens";
import { db } from "@/lib/db";
import { getI18n } from "@/lib/i18n/server";

import { ResetForm } from "./ResetForm";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getI18n()).t("auth.reset.title") };
}

export default async function ResetPasswordPage({ searchParams }: { searchParams: Promise<{ token?: string | string[] }> }) {
  const { token } = await searchParams;
  const { t } = await getI18n();
  const link = typeof token === "string" ? await findToken(db, token, "RESET_PASSWORD") : null;
  if (!link) {
    return (
      <AuthSheet title={t("auth.reset.expiredTitle")} description={t("auth.reset.expired")}>
        <ButtonLink href="/auth/forgot">{t("auth.reset.newLink")}</ButtonLink>
      </AuthSheet>
    );
  }
  return <ResetForm token={token as string} email={link.email} />;
}
