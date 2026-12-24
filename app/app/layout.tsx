import { getServerSession } from "next-auth";
import { redirect } from "next/navigation";
import type { ReactNode } from "react";

import { ConfirmEmailBanner } from "@/components/auth/ConfirmEmailBanner";
import { AppShell } from "@/components/layout/AppShell";
import { WorkspaceProvider, type ActiveWorkspace } from "@/components/layout/WorkspaceContext";
import { AiOptimizerProvider } from "@/context/AiOptimizerContext";
import { db } from "@/lib/db";
import { isPlatformAdmin } from "@/lib/devtools/access";
import { isEmailConfigured } from "@/lib/email/send";
import { DEFAULT_DISPLAY_TIME_ZONE } from "@/lib/i18n/format";
import { TimeZoneProvider } from "@/lib/i18n/time-zone";
import { resolveWorkspaceContext, workspacePermissions } from "@/lib/workspaces";
import { authOptions } from "@/server/auth";

export default async function AppLayout({ children }: { children: ReactNode }) {
  const session = await getServerSession(authOptions);
  const userId = session?.user?.id;
  if (!userId) redirect("/auth/login");

  const [context, memberships] = await Promise.all([
    resolveWorkspaceContext(userId),
    db.membership.findMany({
      where: { userId },
      orderBy: { createdAt: "asc" },
      select: { role: true, organization: { select: { id: true, name: true, defaultCurrency: true, timeZone: true } } },
    }),
  ]);
  const active = memberships.find(({ organization }) => organization.id === context?.organizationId);
  const workspace: ActiveWorkspace | null =
    active && context
      ? {
          id: active.organization.id,
          name: active.organization.name,
          role: active.role,
          currency: active.organization.defaultCurrency,
          timeZone: active.organization.timeZone,
          permissions: [...workspacePermissions(context.role)],
        }
      : null;

  const needsConfirmation = isEmailConfigured() && session.user?.emailVerified === false;

  return (
    <TimeZoneProvider timeZone={workspace?.timeZone ?? DEFAULT_DISPLAY_TIME_ZONE}>
      <WorkspaceProvider
        value={{
          workspace,
          workspaces: memberships.map(({ role, organization }) => ({ id: organization.id, name: organization.name, role })),
          user: { name: session.user?.name ?? null, email: session.user?.email ?? null },
          isPlatformAdmin: isPlatformAdmin(session),
        }}
      >
        <AiOptimizerProvider>
          <AppShell>
            {needsConfirmation && session.user?.email ? <ConfirmEmailBanner email={session.user.email} /> : null}
            {children}
          </AppShell>
        </AiOptimizerProvider>
      </WorkspaceProvider>
    </TimeZoneProvider>
  );
}
