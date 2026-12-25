import type { Metadata } from "next";
import { redirect } from "next/navigation";

import { ButtonLink } from "@/components/ui/Button";
import { Facts } from "@/components/ui/Facts";
import { Badge, EmptyState, PageHeader, Section } from "@/components/ui/Section";
import { db } from "@/lib/db";
import { getI18n } from "@/lib/i18n/server";
import { getPageSession, getPageWorkspace } from "@/lib/page-session";

import { NewWorkspace } from "./NewWorkspace";
import { WorkspaceSwitchButton } from "./WorkspaceSwitchButton";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getI18n()).t("team.workspaces") };
}

export default async function WorkspacesPage() {
  const userId = (await getPageSession())?.user?.id;
  if (!userId) redirect("/auth/login");

  const [{ t }, active, memberships] = await Promise.all([
    getI18n(),
    getPageWorkspace(userId),
    db.membership.findMany({
      where: { userId },
      include: { organization: { select: { name: true, _count: { select: { memberships: true } } } } },
      orderBy: { createdAt: "asc" },
    }),
  ]);

  return (
    <>
      <PageHeader title={t("team.workspaces")} description={t("team.workspacesDescription")} actions={memberships.length > 0 ? <NewWorkspace /> : null} />
      <Section>
        {memberships.length === 0 ? (
          <EmptyState title={t("team.noWorkspace")} description={t("team.noWorkspaceDescription")} action={<NewWorkspace />} />
        ) : (
          <ul className="divide-y divide-line">
            {memberships.map(({ id, organizationId, role, organization }) => (
              <li key={id} className="flex flex-wrap items-center justify-between gap-3 py-4">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <h2 className="min-w-0 break-words text-lg">{organization.name}</h2>
                    {organizationId === active?.organizationId ? <Badge tone="success">{t("team.active")}</Badge> : null}
                  </div>
                  <Facts items={[t("team.yourRole", { role: t(`team.roles.${role}`) }), t("team.memberCount", { count: organization._count.memberships })]} />
                </div>
                <div className="flex flex-wrap gap-2">
                  <ButtonLink href={`/app/workspaces/${organizationId}`} variant="secondary" size="sm" aria-label={t("team.membersOf", { name: organization.name })}>
                    {t("team.members")}
                  </ButtonLink>
                  {organizationId === active?.organizationId ? null : <WorkspaceSwitchButton organizationId={organizationId} name={organization.name} />}
                </div>
              </li>
            ))}
          </ul>
        )}
      </Section>
    </>
  );
}
