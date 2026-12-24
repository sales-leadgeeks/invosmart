import { redirect } from "next/navigation";

import { db } from "@/lib/db";
import { getI18n } from "@/lib/i18n/server";
import { getPageSession, getPageWorkspace } from "@/lib/page-session";
import { getWorkspaceSettings } from "@/lib/workspace-settings";
import { hasWorkspacePermission, workspaceScope, type WorkspacePermission } from "@/lib/workspaces";

/**
 * Session, workspace and translations for a page inside /app. Redirects when
 * the visitor is signed out or has no workspace; `can` decides what to render.
 */
export const loadAppPage = async () => {
  const session = await getPageSession();
  const userId = session?.user?.id;
  if (!userId) redirect("/auth/login");
  const workspace = await getPageWorkspace(userId);
  if (!workspace?.organizationId) redirect("/app/workspaces");
  const settings = await getWorkspaceSettings(db, workspace.organizationId);
  return {
    session,
    userId,
    organizationId: workspace.organizationId,
    scope: workspaceScope(workspace),
    settings,
    can: (permission: WorkspacePermission) => hasWorkspacePermission(workspace.role, permission),
    ...(await getI18n(settings.timeZone)),
  };
};
