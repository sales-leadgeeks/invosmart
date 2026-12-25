import type { Metadata } from "next";

import { FileLink } from "@/components/ui/Button";
import { Notice, PageHeader, Section, SectionBody, SectionHeader } from "@/components/ui/Section";
import { db } from "@/lib/db";
import { getI18n } from "@/lib/i18n/server";
import { loadAppPage } from "@/lib/invoices/page-data";
import { closedRecordYears } from "@/lib/retention/purge";

import { GeneralSettings } from "./GeneralSettings";
import { IdentitySettings } from "./IdentitySettings";
import { OwnerSettings } from "./OwnerSettings";
import { TaxSettings } from "./TaxSettings";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getI18n()).t("workspaceSettings.title") };
}

const loadOwnerView = async (organizationId: string, userId: string) => {
  const [account, others] = await Promise.all([
    db.user.findUniqueOrThrow({ where: { id: userId }, select: { email: true, password: true } }),
    db.membership.findMany({
      where: { organizationId, userId: { not: userId } },
      select: { id: true, user: { select: { name: true, email: true } } },
      orderBy: { createdAt: "asc" },
    }),
  ]);
  return {
    identity: { email: account.email, hasPassword: account.password !== null },
    members: others.map(({ id, user }) => ({ id, name: user.name ? `${user.name} (${user.email})` : user.email })),
  };
};

export default async function WorkspaceSettingsPage() {
  const { t, organizationId, userId, settings, can } = await loadAppPage();
  const owner = can("own_workspace") ? await loadOwnerView(organizationId, userId) : null;

  return (
    <>
      <PageHeader title={t("workspaceSettings.title")} description={t("workspaceSettings.description", { name: settings.name })} />
      {can("manage_workspace") ? (
        <div className="grid items-start gap-x-12 gap-y-10 xl:grid-cols-2">
          <div className="flex min-w-0 flex-col gap-10">
            <GeneralSettings settings={settings} timeZones={Intl.supportedValuesOf("timeZone")} />
            <IdentitySettings settings={settings} />
          </div>
          <div className="flex min-w-0 flex-col gap-10">
            <TaxSettings settings={settings} />
            <Section>
              <SectionHeader title={t("dataControls.exportTitle")} description={t("dataControls.exportDescription")} />
              <SectionBody>
                <FileLink href={`/api/workspaces/${organizationId}/export`}>{t("dataControls.exportAction")}</FileLink>
              </SectionBody>
            </Section>
            {owner ? <OwnerSettings workspace={{ id: organizationId, name: settings.name }} {...owner} recordYears={closedRecordYears()} /> : null}
          </div>
        </div>
      ) : (
        <Notice tone="warning">{t("workspaceSettings.noAccess")}</Notice>
      )}
    </>
  );
}
