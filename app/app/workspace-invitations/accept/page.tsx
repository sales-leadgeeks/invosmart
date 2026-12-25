import type { Metadata } from "next";
import { redirect } from "next/navigation";

import { ButtonLink } from "@/components/ui/Button";
import { EmptyState } from "@/components/ui/Section";
import { db } from "@/lib/db";
import type { MessageKey } from "@/lib/i18n";
import { getI18n } from "@/lib/i18n/server";
import { getPageSession } from "@/lib/page-session";
import { hashInvitationToken } from "@/lib/team/invitations";
import { invitationProblem } from "@/lib/team/members";

import { JoinButton } from "./JoinButton";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getI18n()).t("team.invitation"), referrer: "no-referrer" };
}

export default async function AcceptInvitationPage({ searchParams }: { searchParams: Promise<{ token?: string | string[] }> }) {
  const user = (await getPageSession())?.user;
  if (!user?.id || !user.email) redirect("/auth/login");
  const { token } = await searchParams;
  const { t } = await getI18n();
  const invitation =
    typeof token === "string"
      ? await db.workspaceInvitation.findUnique({
          where: { tokenHash: hashInvitationToken(token) },
          select: { email: true, role: true, expiresAt: true, acceptedAt: true, revokedAt: true, organization: { select: { name: true } } },
        })
      : null;
  const problem = invitationProblem(invitation, user.email);

  return (
    <div>
      {invitation && !problem ? (
        <EmptyState
          titleAs="h1"
          className="border-b-0! pt-0!"
          title={t("team.joinTitle", { name: invitation.organization.name })}
          description={t("team.joinDescription", { role: t(`team.roles.${invitation.role}`), email: user.email })}
          action={<JoinButton token={token as string} />}
        />
      ) : (
        <EmptyState
          titleAs="h1"
          className="border-b-0! pt-0!"
          title={t("team.invitationUnusable")}
          description={t(`errors.${problem?.code}` as MessageKey)}
          action={<ButtonLink href="/app/workspaces">{t("nav.manageWorkspaces")}</ButtonLink>}
        />
      )}
    </div>
  );
}
