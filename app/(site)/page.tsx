import type { Metadata } from "next";
import Link from "next/link";

import { Discount, Languages, Portal, Quote, Recurring, Report, Rows, Rupiah, Tax, Team, Wallet, Zones } from "@/components/art/vignettes";
import { Bento } from "@/components/site/Bento";
import { DeskStory } from "@/components/site/DeskStory";
import { ExampleHistory } from "@/components/site/fragments";
import { NotaSet } from "@/components/site/NotaSet";
import { ButtonLink } from "@/components/ui/Button";
import { appUrl } from "@/lib/app-url";
import { isRegistrationOpen } from "@/lib/auth/registration";
import { LOCALES } from "@/lib/i18n/core";
import { getI18n } from "@/lib/i18n/server";
import { isSignedIn } from "@/lib/signed-in";
import { publicPageMetadata } from "@/lib/site-metadata";

/** What stays with you, and what is for the books. The first of each is the large one. */
const COPIES = [
  {
    name: "you",
    paper: "bg-[rgb(var(--paper-copy))]",
    features: [
      { text: "more.recurring", art: Recurring, large: true },
      { text: "more.quotes", art: Quote },
      { text: "local.time", art: Zones },
      { text: "more.team", art: Team },
      { text: "more.discounts", art: Discount },
    ],
  },
  {
    name: "books",
    paper: "bg-[rgb(var(--paper-books))]",
    features: [
      { text: "more.reports", art: Report, large: true },
      { text: "local.tax", art: Tax },
      { text: "local.rupiah", art: Rupiah },
      { text: "more.expenses", art: Wallet },
      { text: "more.spreadsheets", art: Rows },
    ],
  },
] as const;

const FOR_THE_CLIENT = [
  { text: "more.portal", art: Portal },
  { text: "local.language", art: Languages },
] as const;

const container = "mx-auto w-full max-w-[82rem] px-5 sm:px-8 lg:px-12";

export async function generateMetadata(): Promise<Metadata> {
  const { t, locale } = await getI18n();
  return publicPageMetadata({ path: "/", title: t("meta.title"), description: t("meta.description"), locale });
}

export default async function LandingPage() {
  const [{ t }, signedIn] = await Promise.all([getI18n(), isSignedIn()]);
  const start = signedIn
    ? { href: "/app/dashboard", label: t("footer.openApp") }
    : isRegistrationOpen()
      ? { href: "/auth/register", label: t("footer.register") }
      : { href: "/auth/login", label: t("footer.login") };
  const structuredData = {
    "@context": "https://schema.org",
    "@type": "WebApplication",
    name: "InvoSmart",
    url: appUrl("/"),
    description: t("meta.description"),
    applicationCategory: "BusinessApplication",
    operatingSystem: "Web",
    inLanguage: LOCALES,
  };
  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(structuredData).replace(/</g, "\\u003c") }} />
      <DeskStory t={t}>
        <h1 className="type-display max-w-[14ch] text-balance">{t("landing.title")}</h1>
        <p className="mt-6 max-w-[46ch] text-lg leading-relaxed">{t("landing.lead")}</p>
        <ButtonLink href={start.href} className="mt-8 min-h-12 px-6! text-base!">
          {start.label}
        </ButtonLink>
      </DeskStory>

      {/* One nota as wide as the window: what stays on the stub, holes, and the sheet that leaves. */}
      <section aria-labelledby="client" className="relative grid overflow-clip border-t border-edge lg:grid-cols-2">
        <div className="flex flex-col justify-between gap-10 px-5 py-14 sm:px-8 lg:py-16 lg:pl-[max(3rem,calc(50vw-38rem))] lg:pr-10">
          <h2 id="client" className="type-title max-w-[16ch] lg:text-5xl">
            {t("landing.copies.client.title")}
          </h2>
          <Bento t={t} features={FOR_THE_CLIENT} className="[&>li]:bg-art-paper/35 [&>li]:hover:bg-art-paper/70" />
        </div>
        <div className="relative grid">
          <span aria-hidden className="perforated-x absolute inset-x-0 -top-[1.5px] z-20 lg:hidden" />
          <span aria-hidden className="perforated-y absolute inset-y-0 -left-[1.5px] z-20 max-lg:hidden" />
          <NotaSet />
        </div>
      </section>

      {COPIES.map(({ name, paper, features }) => (
        <section key={name} aria-labelledby={name} className={`${paper} later border-t border-edge`}>
          <div className={`${container} py-16 lg:py-24`}>
            <div className="flex flex-wrap items-end justify-between gap-x-16 gap-y-8">
              <h2 id={name} className="type-title max-w-[16ch] lg:text-5xl">
                {t(`landing.copies.${name}.title`)}
              </h2>
              {name === "you" ? <ExampleHistory t={t} /> : null}
            </div>
            <Bento t={t} features={features} className="mt-10 lg:grid-cols-4" />
          </div>
        </section>
      ))}

      <section className="border-t border-edge">
        <div className={`${container} grid gap-10 py-16 sm:grid-cols-2 lg:grid-cols-3 lg:gap-16 lg:py-20`}>
          <div>
            <h2 className="text-xl">{t("landing.plain.title")}</h2>
            <p className="mt-3 max-w-[52ch]">{t("landing.plain.body")}</p>
          </div>
          <div>
            <h2 className="text-xl">{t("landing.plain.dataTitle")}</h2>
            <p className="mt-3 max-w-[52ch]">{t("landing.plain.dataBody")}</p>
            <Link href="/privacy" className="ink-link mt-3 inline-block">
              {t("footer.privacy")}
            </Link>
          </div>
          <div>
            <h2 className="text-xl">{t("landing.more.api.title")}</h2>
            <p className="mt-3 max-w-[52ch]">{t("landing.more.api.body")}</p>
          </div>
        </div>
      </section>

      {signedIn || !isRegistrationOpen() ? null : (
        <section className="border-t border-edge">
          <div className={`${container} flex flex-wrap items-end justify-between gap-8 py-16 lg:py-20`}>
            <div>
              <h2 className="type-title lg:text-5xl">{t("landing.closing.title")}</h2>
              <p className="mt-3 text-lg">{t("landing.closing.body")}</p>
            </div>
            <ButtonLink href="/auth/register" className="min-h-12 px-6! text-base!">
              {t("footer.register")}
            </ButtonLink>
          </div>
        </section>
      )}
    </>
  );
}
