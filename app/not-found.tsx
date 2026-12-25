import type { Metadata } from "next";

import { Desk } from "@/components/art/Desk";
import { SheetPage } from "@/components/layout/SheetPage";
import { ButtonLink } from "@/components/ui/Button";
import { EmptyState } from "@/components/ui/Section";
import { getI18n } from "@/lib/i18n/server";
import { isSignedIn } from "@/lib/signed-in";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getI18n()).t("notFound.title") };
}

export default async function NotFound() {
  const [{ t }, signedIn] = await Promise.all([getI18n(), isSignedIn()]);
  return (
    <SheetPage art={<Desk />}>
      <EmptyState
        titleAs="h1"
        className="border-0! pt-0!"
        title={t("notFound.title")}
        description={t("notFound.description")}
        action={signedIn ? <ButtonLink href="/app/dashboard">{t("crash.dashboard")}</ButtonLink> : <ButtonLink href="/">{t("crash.home")}</ButtonLink>}
      />
    </SheetPage>
  );
}
