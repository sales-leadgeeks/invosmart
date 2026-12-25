import type { Metadata } from "next";
import Link from "next/link";

import { ExampleInvoice } from "@/components/site/ExampleInvoice";
import { ButtonLink } from "@/components/ui/Button";
import { appUrl } from "@/lib/app-url";
import { isRegistrationOpen } from "@/lib/auth/registration";
import { LOCALES } from "@/lib/i18n/core";
import { getI18n } from "@/lib/i18n/server";
import { isSignedIn } from "@/lib/signed-in";
import { publicPageMetadata } from "@/lib/site-metadata";

const FLOW = ["write", "send", "remind", "collect", "close"] as const;
const LOCAL = ["rupiah", "tax", "time", "language"] as const;
const MORE = ["quotes", "recurring", "discounts", "portal", "expenses", "reports", "spreadsheets", "team", "api"] as const;

const container = "mx-auto max-w-6xl px-4 sm:px-6";
const sectionTitle = "max-w-2xl text-3xl leading-tight sm:text-4xl";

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
      <section className={`${container} grid items-center gap-12 pb-20 pt-10 lg:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)] lg:gap-16 lg:pb-28 lg:pt-20`}>
        <div>
          <h1 className="text-[2.75rem] leading-[1.02] tracking-[-0.035em] sm:text-6xl lg:text-[4.25rem]">{t("landing.title")}</h1>
          <p className="mt-6 max-w-xl text-pretty text-lg text-muted">{t("landing.lead")}</p>
          <div className="mt-8 flex flex-wrap gap-3">
            <ButtonLink href={start.href} className="min-h-12 px-6 text-base">
              {start.label}
            </ButtonLink>
            {signedIn || !isRegistrationOpen() ? null : (
              <ButtonLink href="/auth/login" variant="secondary" className="min-h-12 px-6 text-base">
                {t("footer.login")}
              </ButtonLink>
            )}
          </div>
        </div>
        <ExampleInvoice t={t} />
      </section>

      <section className="border-t border-line bg-surface">
        <div className={`${container} py-20`}>
          <h2 className={sectionTitle}>{t("landing.flow.title")}</h2>
          <ol className="mt-12">
            {FLOW.map((step) => (
              <li key={step} className="group relative grid gap-2 pb-12 pl-8 last:pb-0 md:grid-cols-[minmax(0,1fr)_minmax(0,1.6fr)] md:gap-8 md:pl-12">
                <span aria-hidden className="absolute left-[5px] top-3 h-full w-px bg-line group-last:hidden" />
                <span aria-hidden className="absolute left-0 top-[11px] size-[11px] rounded-full bg-muted group-last:bg-success" />
                <h3 className="text-2xl sm:text-3xl">{t(`landing.flow.${step}.title`)}</h3>
                <p className="max-w-xl text-pretty text-muted md:pt-1.5">{t(`landing.flow.${step}.body`)}</p>
              </li>
            ))}
          </ol>
        </div>
      </section>

      <section className="border-t border-line">
        <div className={`${container} py-20`}>
          <h2 className={sectionTitle}>{t("landing.local.title")}</h2>
          <div className="mt-10 grid gap-x-16 gap-y-10 sm:grid-cols-2">
            {LOCAL.map((item) => (
              <div key={item} className="max-w-md">
                <h3 className="text-xl">{t(`landing.local.${item}.title`)}</h3>
                <p className="mt-2 text-pretty text-muted">{t(`landing.local.${item}.body`)}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      <section className="border-t border-line">
        <div className={`${container} grid gap-10 py-20 lg:grid-cols-[minmax(0,1fr)_minmax(0,2.4fr)]`}>
          <h2 className="text-2xl">{t("landing.more.title")}</h2>
          <dl className="grid gap-x-10 gap-y-6 text-sm sm:grid-cols-2 lg:grid-cols-3">
            {MORE.map((item) => (
              <div key={item}>
                <dt className="font-semibold">{t(`landing.more.${item}.title`)}</dt>
                <dd className="mt-1 text-pretty text-muted">{t(`landing.more.${item}.body`)}</dd>
              </div>
            ))}
          </dl>
        </div>
      </section>

      <section className="border-t border-line">
        <div className={`${container} grid gap-10 py-20 sm:grid-cols-2 sm:gap-16`}>
          <div className="max-w-md">
            <h2 className="text-2xl">{t("landing.plain.title")}</h2>
            <p className="mt-3 text-pretty text-muted">{t("landing.plain.body")}</p>
          </div>
          <div className="max-w-md">
            <h2 className="text-2xl">{t("landing.plain.dataTitle")}</h2>
            <p className="mt-3 text-pretty text-muted">{t("landing.plain.dataBody")}</p>
            <Link href="/privacy" className="mt-3 inline-block text-primary-ink underline underline-offset-4">
              {t("footer.privacy")}
            </Link>
          </div>
        </div>
      </section>

      {signedIn || !isRegistrationOpen() ? null : (
        <section className="border-t border-line bg-surface">
          <div className={`${container} flex flex-wrap items-end justify-between gap-8 py-20`}>
            <div>
              <h2 className="max-w-xl text-4xl leading-[1.05] tracking-[-0.03em] sm:text-5xl">{t("landing.closing.title")}</h2>
              <p className="mt-4 text-muted">{t("landing.closing.body")}</p>
            </div>
            <ButtonLink href="/auth/register" className="min-h-12 px-6 text-base">
              {t("footer.register")}
            </ButtonLink>
          </div>
        </section>
      )}
    </>
  );
}
