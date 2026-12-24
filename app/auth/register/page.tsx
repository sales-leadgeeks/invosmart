import type { Metadata } from "next";

import { callbackPath } from "@/lib/auth/callback-url";
import { getI18n } from "@/lib/i18n/server";

import { RegisterForm } from "./RegisterForm";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getI18n()).t("auth.register.title") };
}

export default async function RegisterPage({ searchParams }: { searchParams: Promise<{ callbackUrl?: string | string[] }> }) {
  const { callbackUrl } = await searchParams;
  // Kept through both forms, so an invitation still opens after registering.
  const target = typeof callbackUrl === "string" ? callbackPath(callbackUrl) : null;
  return <RegisterForm callbackPath={target} />;
}
