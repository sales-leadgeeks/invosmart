// Relative imports only: scripts/reencrypt-workspace-secrets.ts runs under ts-node without path aliases.
import type { PrismaClient } from "@prisma/client";

import type { ReencryptClient } from "../team/reencrypt-secrets";

/** `User.twoFactorSecret` in the shape lib/team/reencrypt-secrets.ts works on. */
export const twoFactorSecretTable = (db: Pick<PrismaClient, "user">): ReencryptClient["workspaceNotificationEndpoint"] => ({
  findMany: async ({ where, orderBy, take }) =>
    (
      await db.user.findMany({
        where: { ...where, twoFactorSecret: { not: null } },
        orderBy,
        take,
        select: { id: true, twoFactorSecret: true },
      })
    ).map(({ id, twoFactorSecret }) => ({ id, secretCiphertext: twoFactorSecret! })),
  updateMany: ({ where, data }) =>
    db.user.updateMany({ where: { id: where.id, twoFactorSecret: where.secretCiphertext }, data: { twoFactorSecret: data.secretCiphertext } }),
});
