import type { Metadata } from "next";

import { PageHeader, Section } from "@/components/ui/Section";
import { companyInfo } from "@/lib/company";
import { getI18n } from "@/lib/i18n/server";
import { APP_VERSION } from "@/lib/release";

const TOPICS = ["send", "online", "manual", "correct", "tax", "currency", "roles", "ai", "api"] as const;

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getI18n()).t("help.title") };
}

export default async function HelpPage() {
  const { t } = await getI18n();
  const { email } = companyInfo();
  return (
    <>
      <PageHeader title={t("help.title")} description={t("help.description")} />
      <Section className="py-2! sm:py-2!">
        {TOPICS.map((topic) => (
          <div key={topic} className="grid gap-x-10 gap-y-1.5 border-b border-line py-5 last:border-b-0 lg:grid-cols-[18rem_minmax(0,1fr)]">
            <h2 className="text-lg">{t(`help.${topic}.question`)}</h2>
            <div className="max-w-[68ch]">
              {t(`help.${topic}.answer`)}
              {topic === "api" ? (
                <a href="/api/openapi.json" className="ink-link mt-2 block w-fit">
                  {t("help.openApi")}
                </a>
              ) : null}
            </div>
          </div>
        ))}
      </Section>
      {email ? (
        <section className="ls-well mt-7 p-5 text-sm sm:p-6">
          <h2 className="text-lg">{t("help.contactTitle")}</h2>
          <p className="mt-1">
            {t("help.contactBody")}{" "}
            <a href={`mailto:${email}`} className="ink-link">
              {email}
            </a>
          </p>
        </section>
      ) : null}
      <p className="mt-6 px-1 type-label">{t("footer.version", { version: APP_VERSION })}</p>
    </>
  );
}
