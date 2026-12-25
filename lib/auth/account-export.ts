import type { Db } from "@/lib/db";

import { auditAccount, type AccountActor } from "./account";

const MAX_ACTIVITY = 5_000;

/** What the app knows about a person. Business records belong to a workspace and are exported there. */
export const exportAccount = async (db: Db, actor: AccountActor) => {
  const { userId } = actor;
  const [profile, memberships, apiKeys, activity, assistant] = await Promise.all([
    db.user.findUniqueOrThrow({
      where: { id: userId },
      select: {
        id: true,
        name: true,
        email: true,
        emailVerifiedAt: true,
        twoFactorEnabledAt: true,
        locale: true,
        defaultCurrency: true,
        logoUrl: true,
        primaryColor: true,
        fontFamily: true,
        themeMode: true,
        themePrimary: true,
        themeAccent: true,
        mutedNotifications: true,
        createdAt: true,
        updatedAt: true,
      },
    }),
    db.membership.findMany({ where: { userId }, select: { role: true, createdAt: true, organization: { select: { id: true, name: true } } }, orderBy: { createdAt: "asc" } }),
    db.apiKey.findMany({
      where: { createdById: userId },
      select: { name: true, prefix: true, scopes: true, organizationId: true, createdAt: true, lastUsedAt: true, revokedAt: true },
      orderBy: { createdAt: "asc" },
    }),
    db.auditLog.findMany({
      where: { userId },
      select: { action: true, entity: true, entityId: true, tenantId: true, ipAddress: true, createdAt: true },
      orderBy: { createdAt: "desc" },
      take: MAX_ACTIVITY,
    }),
    db.assistantMessage.findMany({
      where: { userId, clearedAt: null },
      select: { organizationId: true, role: true, content: true, createdAt: true },
      orderBy: { createdAt: "asc" },
    }),
  ]);
  auditAccount(userId, "ACCOUNT_EXPORT", actor);
  return {
    exportedAt: new Date().toISOString(),
    profile,
    workspaces: memberships.map(({ role, createdAt, organization }) => ({ ...organization, role, joinedAt: createdAt })),
    apiKeys,
    activity,
    assistant,
  };
};
