import type { Metadata } from "next";

import { Card, CardBody, PageHeader } from "@/components/ui/Card";
import { companyInfo } from "@/lib/company";
import { getI18n } from "@/lib/i18n/server";
import { APP_VERSION } from "@/lib/release";

const TOPICS = ["send", "online", "manual", "correct", "tax", "currency", "roles", "ai", "api"] as const;

const linkClass = "text-primary-ink underline underline-offset-4";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getI18n()).t("help.title") };
}

export default async function HelpPage() {
  const { t } = await getI18n();
  const { email } = companyInfo();
  return (
    <>
      <PageHeader title={t("help.title")} description={t("help.description")} />
      <Card className="max-w-3xl divide-y divide-line">
        {TOPICS.map((topic) => (
          <CardBody key={topic}>
            <h2 className="text-base">{t(`help.${topic}.question`)}</h2>
            <p className="mt-1 text-sm leading-relaxed text-muted">{t(`help.${topic}.answer`)}</p>
            {topic === "api" ? (
              <a href="/api/openapi.json" className={`mt-2 inline-block text-sm ${linkClass}`}>
                {t("help.openApi")}
              </a>
            ) : null}
          </CardBody>
        ))}
      </Card>
      {email ? (
        <section className="mt-6 max-w-3xl text-sm">
          <h2 className="text-base">{t("help.contactTitle")}</h2>
          <p className="mt-1 text-muted">
            {t("help.contactBody")}{" "}
            <a href={`mailto:${email}`} className={linkClass}>
              {email}
            </a>
          </p>
        </section>
      ) : null}
      <p className="mt-6 text-xs text-muted">{t("footer.version", { version: APP_VERSION })}</p>
    </>
  );
}
