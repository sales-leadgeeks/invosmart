import type { Metadata } from "next";
import Link from "next/link";

import { ButtonLink } from "@/components/ui/Button";
import { Card, EmptyState } from "@/components/ui/Card";
import { getI18n } from "@/lib/i18n/server";
import { isSignedIn } from "@/lib/signed-in";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getI18n()).t("notFound.title") };
}

export default async function NotFound() {
  const [{ t }, signedIn] = await Promise.all([getI18n(), isSignedIn()]);
  return (
    <div className="mx-auto flex min-h-dvh w-full max-w-xl flex-col px-4 py-6">
      <header>
        <Link href="/" className="text-lg font-semibold tracking-tight">
          InvoSmart
        </Link>
      </header>
      <main className="flex flex-1 items-center py-10">
        <Card className="w-full">
          <EmptyState
            titleAs="h1"
            title={t("notFound.title")}
            description={t("notFound.description")}
            action={signedIn ? <ButtonLink href="/app/dashboard">{t("crash.dashboard")}</ButtonLink> : <ButtonLink href="/">{t("crash.home")}</ButtonLink>}
          />
        </Card>
      </main>
    </div>
  );
}
