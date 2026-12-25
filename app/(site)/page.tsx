import type { Metadata } from "next";
import Link from "next/link";

import { ExampleHistory } from "@/components/site/fragments";
import { NotaSet } from "@/components/site/NotaSet";
import { ButtonLink } from "@/components/ui/Button";
import { appUrl } from "@/lib/app-url";
import { isRegistrationOpen } from "@/lib/auth/registration";
import { LOCALES } from "@/lib/i18n/core";
import { getI18n } from "@/lib/i18n/server";
import { isSignedIn } from "@/lib/signed-in";
import { publicPageMetadata } from "@/lib/site-metadata";

/** What each copy of an invoice is for, in the order the sheets lie on each other. */
const COPIES = [
  { name: "client", paper: "bg-[rgb(var(--paper-original))]", facts: ["flow.send", "flow.collect", "more.portal", "local.language", "flow.close"] },
  { name: "you", paper: "bg-[rgb(var(--paper-copy))]", facts: ["flow.write", "flow.remind", "more.quotes", "more.recurring", "more.discounts", "local.time", "more.team"] },
  { name: "books", paper: "bg-[rgb(var(--paper-books))]", facts: ["local.tax", "local.rupiah", "more.reports", "more.expenses", "more.spreadsheets", "more.api"] },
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
      {/* One nota as wide as the window: what stays on the stub, holes, and the sheet that leaves. */}
      <section className="relative grid overflow-clip border-t border-edge lg:min-h-[38rem] lg:grid-cols-2">
        <div className="px-5 pb-14 pt-10 sm:px-8 lg:py-16 lg:pl-[max(3rem,calc(50vw-38rem))] lg:pr-12">
          <h1 className="type-display max-w-[13ch]">{t("landing.title")}</h1>
          <p className="mt-7 max-w-[48ch] text-lg leading-relaxed">{t("landing.lead")}</p>
          <div className="mt-8">
            <ButtonLink href={start.href} className="min-h-12 px-6! text-base!">
              {start.label}
            </ButtonLink>
          </div>
        </div>
        <div className="relative grid">
          <span aria-hidden className="perforated-x absolute inset-x-0 -top-[1.5px] z-20 lg:hidden" />
          <span aria-hidden className="perforated-y absolute inset-y-0 -left-[1.5px] z-20 max-lg:hidden" />
          <NotaSet />
        </div>
      </section>

      {COPIES.map(({ name, paper, facts }) => (
        <section key={name} aria-labelledby={name} className={`${paper} border-t border-edge`}>
          <div className={`${container} grid gap-x-16 gap-y-8 py-16 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.6fr)] lg:py-24`}>
            <div>
              <h2 id={name} className="type-title max-w-[16ch] lg:text-5xl">
                {t(`landing.copies.${name}.title`)}
              </h2>
              {name === "you" ? <ExampleHistory t={t} /> : null}
            </div>
            <dl className="border-t-2 border-primary-ink">
              {facts.map((fact) => (
                <div key={fact} className="grid gap-x-8 gap-y-1 border-b border-line py-4 sm:grid-cols-[11rem_minmax(0,1fr)]">
                  <dt className="font-bold">{t(`landing.${fact}.title`)}</dt>
                  <dd className="max-w-[60ch]">{t(`landing.${fact}.body`)}</dd>
                </div>
              ))}
            </dl>
          </div>
        </section>
      ))}

      <section className="border-t border-edge">
        <div className={`${container} grid gap-10 py-16 sm:grid-cols-2 sm:gap-16 lg:py-20`}>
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
