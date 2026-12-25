import type { Metadata } from "next";
import Link from "next/link";

import { AuthSheet, authLinkClass } from "@/components/auth/AuthSheet";
import { isEmailConfigured } from "@/lib/email/send";
import { getI18n } from "@/lib/i18n/server";

import { ForgotForm } from "./ForgotForm";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getI18n()).t("auth.forgot.title") };
}

export default async function ForgotPasswordPage() {
  const { t } = await getI18n();
  const back = (
    <Link href="/auth/login" className={authLinkClass}>
      {t("auth.backToSignIn")}
    </Link>
  );
  if (!isEmailConfigured()) {
    return <AuthSheet title={t("auth.forgot.notConfiguredTitle")} description={t("auth.forgot.notConfigured")} footer={back} />;
  }
  return <ForgotForm footer={back} />;
}
