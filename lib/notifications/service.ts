import { z } from "zod";

import type { DbTx } from "@/lib/db";

import { NOTIFICATION_CATEGORIES, NOTIFICATION_TYPES, type NotificationCategory, type NotificationData, type NotificationType } from "./types";

export type NotificationInput = {
  type: NotificationType;
  /** Page inside the app that shows what happened. */
  href: string;
  data: NotificationData;
  /** The member who did it does not need to hear about it. */
  exceptUserId?: string | null;
  /** Only for members who can act on it. */
  managersOnly?: boolean;
};

const mutedOf = (value: unknown): NotificationCategory[] =>
  Array.isArray(value) ? NOTIFICATION_CATEGORIES.filter((category) => value.includes(category)) : [];

/** One row per event and member who has the category on. Repeating it changes nothing. */
export const notifyMembers = async (
  tx: Pick<DbTx, "membership" | "notification">,
  organizationId: string,
  inputs: Array<NotificationInput & { key: string }>,
): Promise<void> => {
  if (inputs.length === 0) return;
  const members = await tx.membership.findMany({
    where: { organizationId },
    select: { userId: true, role: true, user: { select: { mutedNotifications: true } } },
  });
  const data = inputs.flatMap(({ type, href, data: values, key, exceptUserId, managersOnly }) =>
    members
      .filter(
        ({ userId, role, user }) =>
          userId !== exceptUserId &&
          (!managersOnly || role === "OWNER" || role === "ADMIN") &&
          !mutedOf(user.mutedNotifications).includes(NOTIFICATION_TYPES[type]),
      )
      .map(({ userId }) => ({ organizationId, userId, type, href, data: values, key })),
  );
  if (data.length > 0) await tx.notification.createMany({ data, skipDuplicates: true });
};

type Reader = { userId: string; organizationId: string };

const PAGE = 20;

/** The newest notifications of one member in one workspace; `before` continues after a page. */
export const listNotifications = async (db: Pick<DbTx, "notification">, reader: Reader, { before, take = PAGE }: { before?: string; take?: number } = {}) => {
  const rows = await db.notification.findMany({
    where: reader,
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    take: take + 1,
    ...(before ? { cursor: { id: before }, skip: 1 } : {}),
    select: { id: true, type: true, data: true, href: true, readAt: true, createdAt: true },
  });
  return { notifications: rows.slice(0, take), nextCursor: rows.length > take ? rows[take - 1].id : null };
};

export type NotificationRow = Awaited<ReturnType<typeof listNotifications>>["notifications"][number];

export const countUnread = (db: Pick<DbTx, "notification">, reader: Reader): Promise<number> =>
  db.notification.count({ where: { ...reader, readAt: null } });

export const MarkReadSchema = z.union([z.object({ all: z.literal(true) }).strict(), z.object({ id: z.string().min(1).max(64) }).strict()]);

export const markRead = async (db: Pick<DbTx, "notification">, reader: Reader, input: z.output<typeof MarkReadSchema>): Promise<void> => {
  await db.notification.updateMany({
    where: { ...reader, readAt: null, ...("id" in input ? { id: input.id } : {}) },
    data: { readAt: new Date() },
  });
};

export const PreferencesSchema = z.object({ muted: z.array(z.enum(NOTIFICATION_CATEGORIES)).max(NOTIFICATION_CATEGORIES.length) }).strict();

export const getMuted = async (db: Pick<DbTx, "user">, userId: string): Promise<NotificationCategory[]> =>
  mutedOf((await db.user.findUniqueOrThrow({ where: { id: userId }, select: { mutedNotifications: true } })).mutedNotifications);

export const setMuted = async (db: Pick<DbTx, "user">, userId: string, muted: NotificationCategory[]): Promise<void> => {
  await db.user.update({ where: { id: userId }, data: { mutedNotifications: [...new Set(muted)] } });
};
