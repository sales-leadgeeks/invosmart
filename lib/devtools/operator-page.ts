import { db } from "@/lib/db";
import { requirePlatformAdminPage } from "@/lib/devtools/require-platform-admin";
import { getI18n } from "@/lib/i18n/server";
import { getPageWorkspace } from "@/lib/page-session";
import { getWorkspaceSettings } from "@/lib/workspace-settings";

/**
 * Every operator page starts with this: a layout is not checked again when the
 * visitor moves between pages. Times are shown in the zone of the
 * administrator's own workspace.
 */
export const loadOperatorPage = async () => {
  const { user } = await requirePlatformAdminPage();
  const workspace = await getPageWorkspace(user.id);
  const settings = workspace?.organizationId ? await getWorkspaceSettings(db, workspace.organizationId) : null;
  return { userId: user.id, ...(await getI18n(settings?.timeZone)) };
};
