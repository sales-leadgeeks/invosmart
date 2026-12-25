import type { Metadata } from "next";
import Link from "next/link";

import { AuthSheet, authLinkClass } from "@/components/auth/AuthSheet";
import { callbackPath } from "@/lib/auth/callback-url";
import { invitationTokenIn, isRegistrationOpen, mayRegisterWithLink } from "@/lib/auth/registration";
import { db } from "@/lib/db";
import { getI18n } from "@/lib/i18n/server";
import { publicPageMetadata } from "@/lib/site-metadata";

import { RegisterForm } from "./RegisterForm";

export async function generateMetadata(): Promise<Metadata> {
  const { t, locale } = await getI18n();
  const title = t("auth.register.title");
  if (!isRegistrationOpen()) return { title };
  return { title, ...publicPageMetadata({ path: "/auth/register", title, description: t("auth.register.metaDescription"), locale }) };
}

export default async function RegisterPage({ searchParams }: { searchParams: Promise<{ callbackUrl?: string | string[] }> }) {
  const { callbackUrl } = await searchParams;
  // Kept through both forms, so an invitation still opens after registering.
  const target = typeof callbackUrl === "string" ? callbackPath(callbackUrl) : null;
  const invitation = invitationTokenIn(target);
  if (await mayRegisterWithLink(db, invitation)) return <RegisterForm callbackPath={target} invitation={invitation} />;

  const { t } = await getI18n();
  return (
    <AuthSheet
      title={t("auth.register.closedTitle")}
      description={t(invitation ? "auth.register.closedLink" : "auth.register.closed")}
      footer={
        <>
          {t("auth.register.haveAccount")}{" "}
          <Link href={target ? `/auth/login?callbackUrl=${encodeURIComponent(target)}` : "/auth/login"} className={authLinkClass}>
            {t("auth.register.signIn")}
          </Link>
        </>
      }
    />
  );
}
