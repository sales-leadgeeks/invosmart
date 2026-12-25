import type { Metadata } from "next";

import { callbackPath } from "@/lib/auth/callback-url";
import { invitationTokenIn, mayRegisterWithLink } from "@/lib/auth/registration";
import { db } from "@/lib/db";
import { isEmailConfigured } from "@/lib/email/send";
import { getI18n } from "@/lib/i18n/server";
import { publicPageMetadata } from "@/lib/site-metadata";
import { isGoogleConfigured } from "@/server/auth";

import { LoginForm } from "./LoginForm";

export async function generateMetadata(): Promise<Metadata> {
  const { t, locale } = await getI18n();
  const title = t("auth.signIn.title");
  return { title, ...publicPageMetadata({ path: "/auth/login", title, description: t("auth.signIn.metaDescription"), locale }) };
}

type SearchParams = Record<string, string | string[] | undefined>;

const NOTICES = { "password-changed": "auth.signIn.passwordChanged", "signed-out": "auth.signIn.signedOutEverywhere", "account-deleted": "auth.signIn.accountDeleted" } as const;

const isNotice = (value: string | undefined): value is keyof typeof NOTICES => value !== undefined && Object.hasOwn(NOTICES, value);

export default async function LoginPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const params = await searchParams;
  const read = (name: string) => (typeof params[name] === "string" ? params[name] : undefined);
  const { t } = await getI18n();
  const target = callbackPath(read("callbackUrl"));
  const canRegister = await mayRegisterWithLink(db, invitationTokenIn(target));
  const reason = read("notice");
  const registered = read("registered") === "1" ? t(isEmailConfigured() ? "auth.signIn.registeredEmail" : "auth.signIn.registered") : null;
  return (
    <LoginForm
      callbackPath={target}
      registerHref={!canRegister ? null : read("callbackUrl") ? `/auth/register?callbackUrl=${encodeURIComponent(target)}` : "/auth/register"}
      error={read("error")}
      notice={isNotice(reason) ? t(NOTICES[reason]) : registered}
      googleEnabled={isGoogleConfigured()}
    />
  );
}
