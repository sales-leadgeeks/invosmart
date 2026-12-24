import { getServerSession } from "next-auth";
import type { Metadata } from "next";
import { redirect } from "next/navigation";

import { ButtonLink } from "@/components/ui/Button";
import { Badge, Card, EmptyState, PageHeader } from "@/components/ui/Card";
import { db } from "@/lib/db";
import { getI18n } from "@/lib/i18n/server";
import { resolveWorkspaceContext } from "@/lib/workspaces";
import { authOptions } from "@/server/auth";

import { NewWorkspace } from "./NewWorkspace";
import { WorkspaceSwitchButton } from "./WorkspaceSwitchButton";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getI18n()).t("team.workspaces") };
}

export default async function WorkspacesPage() {
  const userId = (await getServerSession(authOptions))?.user?.id;
  if (!userId) redirect("/auth/login");

  const [{ t }, active, memberships] = await Promise.all([
    getI18n(),
    resolveWorkspaceContext(userId),
    db.membership.findMany({
      where: { userId },
      include: { organization: { select: { name: true, _count: { select: { memberships: true } } } } },
      orderBy: { createdAt: "asc" },
    }),
  ]);

  return (
    <>
      <PageHeader title={t("team.workspaces")} description={t("team.workspacesDescription")} actions={<NewWorkspace />} />
      <Card>
        {memberships.length === 0 ? (
          <EmptyState title={t("team.noWorkspace")} description={t("team.noWorkspaceDescription")} />
        ) : (
          <ul className="divide-y divide-line">
            {memberships.map(({ id, organizationId, role, organization }) => (
              <li key={id} className="flex flex-wrap items-center justify-between gap-3 px-4 py-4 sm:px-5">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <h2 className="min-w-0 break-words text-base">{organization.name}</h2>
                    {organizationId === active?.organizationId ? <Badge tone="success">{t("team.active")}</Badge> : null}
                  </div>
                  <p className="mt-0.5 text-sm text-muted">
                    {t("team.yourRole", { role: t(`team.roles.${role}`) })} · {t("team.memberCount", { count: organization._count.memberships })}
                  </p>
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
      </Card>
    </>
  );
}
