import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";

import { ButtonLink } from "@/components/ui/Button";
import { PageHeader } from "@/components/ui/Section";
import { db } from "@/lib/db";
import { getI18n } from "@/lib/i18n/server";
import { admitsNewPeople } from "@/lib/auth/registration";
import { getPageSession, getPageWorkspace } from "@/lib/page-session";
import { hasWorkspacePermission, resolveWorkspaceContext } from "@/lib/workspaces";

import { Invitations } from "./Invitations";
import { MemberList } from "./MemberList";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getI18n()).t("nav.team") };
}

export default async function WorkspacePage({ params }: { params: Promise<{ id: string }> }) {
  const userId = (await getPageSession())?.user?.id;
  if (!userId) redirect("/auth/login");
  const { id } = await params;
  const [workspace, active] = await Promise.all([resolveWorkspaceContext(userId, id), getPageWorkspace(userId)]);
  if (!workspace?.membership || workspace.organizationId !== id) notFound();

  const { role } = workspace.membership;
  const canManage = hasWorkspacePermission(role, "manage_members");
  const [{ t }, organization, members, invitations, newPeople] = await Promise.all([
    getI18n(),
    db.organization.findUniqueOrThrow({ where: { id }, select: { name: true } }),
    db.membership.findMany({
      where: { organizationId: id },
      select: { id: true, role: true, user: { select: { id: true, name: true, email: true } } },
      orderBy: { createdAt: "asc" },
    }),
    canManage
      ? db.workspaceInvitation.findMany({
          where: { organizationId: id, acceptedAt: null, revokedAt: null },
          select: { id: true, email: true, role: true, expiresAt: true },
          orderBy: { createdAt: "desc" },
        })
      : [],
    canManage ? admitsNewPeople(db, id) : false,
  ]);
  const roles = role === "OWNER" ? (["ADMIN", "MEMBER", "VIEWER"] as const) : (["MEMBER", "VIEWER"] as const);

  return (
    <>
      <PageHeader
        title={organization.name}
        description={t("team.yourRole", { role: t(`team.roles.${role}`) })}
        actions={
          // Handing over and closing are there; the settings follow the active workspace.
          canManage && active?.organizationId === id ? (
            <ButtonLink href="/app/settings/workspace" variant="secondary">
              {t("workspaceSettings.title")}
            </ButtonLink>
          ) : null
        }
      />
      <div className="flex max-w-4xl flex-col gap-10">
        <MemberList workspaceId={id} roles={roles} canManage={canManage} userId={userId} members={members} />
        {canManage ? <Invitations workspaceId={id} roles={roles} invitations={invitations} admitsNewPeople={newPeople} /> : null}
      </div>
    </>
  );
}
