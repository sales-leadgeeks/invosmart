import type { Metadata } from "next";

import { FileLink } from "@/components/ui/Button";
import { Card, CardBody, CardHeader, Notice, PageHeader } from "@/components/ui/Card";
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
        <div className="grid items-start gap-5 xl:grid-cols-2">
          <div className="flex min-w-0 flex-col gap-5">
            <GeneralSettings settings={settings} timeZones={Intl.supportedValuesOf("timeZone")} />
            <IdentitySettings settings={settings} />
          </div>
          <div className="flex min-w-0 flex-col gap-5">
            <TaxSettings settings={settings} />
            <Card>
              <CardHeader title={t("dataControls.exportTitle")} description={t("dataControls.exportDescription")} />
              <CardBody>
                <FileLink href={`/api/workspaces/${organizationId}/export`}>{t("dataControls.exportAction")}</FileLink>
              </CardBody>
            </Card>
            {owner ? <OwnerSettings workspace={{ id: organizationId, name: settings.name }} {...owner} recordYears={closedRecordYears()} /> : null}
          </div>
        </div>
      ) : (
        <Notice tone="warning">{t("workspaceSettings.noAccess")}</Notice>
      )}
    </>
  );
}
