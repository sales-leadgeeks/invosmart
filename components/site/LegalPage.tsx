import { Fragment, type ReactNode } from "react";

import { Notice } from "@/components/ui/Card";
import { companyInfo } from "@/lib/company";
import { interpolateParams } from "@/lib/i18n/core";
import { getI18n } from "@/lib/i18n/server";
import { LEGAL_UPDATED_AT, type LegalDocument } from "@/lib/legal/document";

/** Highlights what still has to be completed: text in [square brackets]. */
const markOpenParts = (text: string): ReactNode =>
  text.split(/(\[[^\]]+\])/).map((part, index) =>
    part.startsWith("[") ? (
      <mark key={index} className="rounded bg-warning/20 px-1 font-medium text-warning">
        {part}
      </mark>
    ) : (
      <Fragment key={index}>{part}</Fragment>
    ),
  );

export async function LegalPage({ document }: { document: LegalDocument }) {
  const { t, locale, format } = await getI18n();
  const { title, summary, sections } = document[locale];
  const company = companyInfo();
  const params = {
    company: company.name ?? t("legal.companyName"),
    address: company.address ?? t("legal.companyAddress"),
    email: company.email ?? t("legal.companyEmail"),
  };
  const print = (text: string) => markOpenParts(interpolateParams(text, params));

  return (
    <article className="mx-auto max-w-6xl px-4 pb-24 pt-10 sm:px-6 lg:pt-16">
      <header className="max-w-3xl">
        <h1 className="text-4xl leading-tight tracking-[-0.03em] sm:text-5xl">{title}</h1>
        <p className="mt-4 text-lg text-muted">{summary}</p>
        <p className="mt-2 text-sm text-muted">{t("legal.updated", { date: format.longDate(LEGAL_UPDATED_AT) })}</p>
        <Notice tone="warning" title={t("legal.draftTitle")} className="mt-8">
          {t("legal.draftBody")}
        </Notice>
      </header>
      <div className="mt-12 grid gap-12 lg:grid-cols-[14rem_minmax(0,1fr)] lg:gap-16">
        <nav aria-label={t("legal.contents")} className="text-sm lg:sticky lg:top-8 lg:self-start">
          <p className="font-semibold">{t("legal.contents")}</p>
          <ol className="mt-2">
            {sections.map((section) => (
              <li key={section.id}>
                <a href={`#${section.id}`} className="inline-flex min-h-8 items-center text-muted underline-offset-4 hover:text-text hover:underline">
                  {section.title}
                </a>
              </li>
            ))}
          </ol>
        </nav>
        <div className="max-w-2xl space-y-10">
          {sections.map((section) => (
            <section key={section.id} id={section.id} className="scroll-mt-8">
              <h2 className="text-2xl">{section.title}</h2>
              {section.body.map((block, index) =>
                typeof block === "string" ? (
                  <p key={index} className="mt-3 leading-relaxed text-muted">
                    {print(block)}
                  </p>
                ) : (
                  <ul key={index} className="mt-3 list-disc space-y-2 pl-5 leading-relaxed text-muted">
                    {block.map((item) => (
                      <li key={item}>{print(item)}</li>
                    ))}
                  </ul>
                ),
              )}
            </section>
          ))}
        </div>
      </div>
    </article>
  );
}
