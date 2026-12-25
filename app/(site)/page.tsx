import type { Metadata } from "next";
import Link from "next/link";

import { Discount, Languages, Portal, Quote, Recurring, Report, Rows, Rupiah, Tax, Team, Wallet, Zones } from "@/components/art/vignettes";
import { GlossyNota } from "@/components/art/GlossyNota";
import { Bento } from "@/components/site/Bento";
import { DeskStory } from "@/components/site/DeskStory";
import { ExampleHistory } from "@/components/site/fragments";
import { NotaSet } from "@/components/site/NotaSet";
import { AccentTitle } from "@/components/ui/AccentTitle";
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
    sheet: "sheet-pink",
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
    sheet: "sheet-yellow",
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

const container = "mx-auto w-full max-w-[80rem] px-3 sm:px-6";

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
        <h1 className="type-display max-w-[15ch] text-balance">
          <AccentTitle title={t("landing.title")} accent={t("landing.titleAccent")} />
        </h1>
        <p className="mt-6 max-w-[46ch] text-lg leading-relaxed">{t("landing.lead")}</p>
        <ButtonLink href={start.href} className="mt-8 min-h-13 px-8! text-lg!">
          {start.label}
        </ButtonLink>
      </DeskStory>

      {/* The set itself: a sheet that leaves, and the two that lie below it. */}
      <section aria-labelledby="client" className={`${container} grid items-center gap-x-12 gap-y-10 overflow-x-clip pt-24 lg:grid-cols-2 lg:pt-36`}>
        <div className="flex flex-col gap-8 px-2">
          <h2 id="client" className="type-title max-w-[16ch] lg:text-6xl">
            {t("landing.copies.client.title")}
          </h2>
          <Bento t={t} features={FOR_THE_CLIENT} material="ls-card" />
        </div>
        <NotaSet />
      </section>

      {COPIES.map(({ name, sheet, features }) => (
        <section key={name} aria-labelledby={name} className={`${container} pt-20 lg:pt-28`}>
          <div className={`ls-card ${sheet} px-3 pb-3 pt-10 sm:px-5 sm:pb-5 lg:pt-14`}>
            <div className="flex flex-wrap items-end justify-between gap-x-16 gap-y-8 px-2 sm:px-5">
              <h2 id={name} className="type-title max-w-[16ch] lg:text-6xl">
                {t(`landing.copies.${name}.title`)}
              </h2>
              {name === "you" ? <ExampleHistory t={t} /> : null}
            </div>
            <Bento t={t} features={features} material="ls-glass" className="mt-10 lg:grid-cols-4" />
          </div>
        </section>
      ))}

      <section className={`${container} pt-20 lg:pt-28`}>
        <div className="ls-well grid gap-10 p-6 sm:grid-cols-2 sm:p-10 lg:grid-cols-3 lg:gap-14">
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
        <section className={`${container} relative pt-28 lg:pt-36`}>
          <div className="ls-color px-6 py-12 sm:px-10 lg:py-16">
            <h2 className="type-title max-w-[18ch] lg:text-6xl">{t("landing.closing.title")}</h2>
            <p className="mt-4 text-lg font-medium">{t("landing.closing.body")}</p>
            <ButtonLink href="/auth/register" variant="secondary" className="mt-8 min-h-13 px-8! text-lg!">
              {t("footer.register")}
            </ButtonLink>
          </div>
          <GlossyNota className="pointer-events-none absolute right-6 top-12 w-36 sm:right-14 sm:w-52 lg:top-16 lg:w-72" />
        </section>
      )}
      <div className="h-20 lg:h-28" />
    </>
  );
}
