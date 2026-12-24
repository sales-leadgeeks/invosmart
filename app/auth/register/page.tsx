import type { Metadata } from "next";

import { callbackPath } from "@/lib/auth/callback-url";
import { getI18n } from "@/lib/i18n/server";
import { publicPageMetadata } from "@/lib/site-metadata";

import { RegisterForm } from "./RegisterForm";

export async function generateMetadata(): Promise<Metadata> {
  const { t, locale } = await getI18n();
  const title = t("auth.register.title");
  return { title, ...publicPageMetadata({ path: "/auth/register", title, description: t("auth.register.metaDescription"), locale }) };
}

export default async function RegisterPage({ searchParams }: { searchParams: Promise<{ callbackUrl?: string | string[] }> }) {
  const { callbackUrl } = await searchParams;
  // Kept through both forms, so an invitation still opens after registering.
  const target = typeof callbackUrl === "string" ? callbackPath(callbackUrl) : null;
  return <RegisterForm callbackPath={target} />;
}
