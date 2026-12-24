import { getServerSession } from "next-auth";
import type { Metadata } from "next";
import { redirect } from "next/navigation";

import { Notice, PageHeader } from "@/components/ui/Card";
import { db } from "@/lib/db";
import { getI18n } from "@/lib/i18n/server";
import { getWorkspaceSettings } from "@/lib/workspace-settings";
import { canManageWorkspace, resolveWorkspaceContext } from "@/lib/workspaces";
import { authOptions } from "@/server/auth";

import { GeneralSettings } from "./GeneralSettings";
import { IdentitySettings } from "./IdentitySettings";
import { TaxSettings } from "./TaxSettings";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getI18n()).t("workspaceSettings.title") };
}

export default async function WorkspaceSettingsPage() {
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) redirect("/auth/login");
  const workspace = await resolveWorkspaceContext(session.user.id);
  if (!workspace?.organizationId) redirect("/app/workspaces");

  const { t } = await getI18n();
  const settings = await getWorkspaceSettings(db, workspace.organizationId);

  return (
    <>
      <PageHeader title={t("workspaceSettings.title")} description={t("workspaceSettings.description", { name: settings.name })} />
      {canManageWorkspace(workspace) ? (
        <div className="grid items-start gap-5 xl:grid-cols-2">
          <div className="flex min-w-0 flex-col gap-5">
            <GeneralSettings settings={settings} timeZones={Intl.supportedValuesOf("timeZone")} />
            <IdentitySettings settings={settings} />
          </div>
          <TaxSettings settings={settings} />
        </div>
      ) : (
        <Notice tone="warning">{t("workspaceSettings.noAccess")}</Notice>
      )}
    </>
  );
}
