import type { Metadata } from "next";

import { AuthCard } from "@/components/auth/AuthCard";
import { ButtonLink } from "@/components/ui/Button";
import { findToken } from "@/lib/auth/tokens";
import { db } from "@/lib/db";
import { getI18n } from "@/lib/i18n/server";

import { VerifyForm } from "./VerifyForm";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getI18n()).t("auth.verify.title") };
}

export default async function VerifyEmailPage({ searchParams }: { searchParams: Promise<{ token?: string | string[]; done?: string }> }) {
  const { token, done } = await searchParams;
  const { t } = await getI18n();
  if (done) {
    return (
      <AuthCard title={t("auth.verify.doneTitle")} description={t("auth.verify.done")}>
        <ButtonLink href="/app/dashboard">{t("auth.verify.continue")}</ButtonLink>
      </AuthCard>
    );
  }
  const link = typeof token === "string" ? await findToken(db, token, "CONFIRM_EMAIL") : null;
  if (!link) {
    return (
      <AuthCard title={t("auth.verify.expiredTitle")} description={t("auth.verify.expired")}>
        <ButtonLink href="/app/profile">{t("auth.verify.openAccount")}</ButtonLink>
      </AuthCard>
    );
  }
  return <VerifyForm token={token as string} email={link.email} />;
}
