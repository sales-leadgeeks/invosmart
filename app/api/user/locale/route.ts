import { NextResponse } from "next/server";

import { accountRoute } from "@/lib/api/account-route";
import { readJson } from "@/lib/api/workspace-route";
import { db } from "@/lib/db";
import { LocaleUpdateSchema } from "@/lib/schemas";

const select = { locale: true } as const;

/** The language saved on the account, for a device that has no choice of its own yet. */
export const GET = accountRoute("locale", async ({ actor }) =>
  NextResponse.json({ data: await db.user.findUniqueOrThrow({ where: { id: actor.userId }, select }) }),
);

export const PATCH = accountRoute("locale", async ({ request, actor }) => {
  const { locale } = await readJson(request, LocaleUpdateSchema);
  return NextResponse.json({ data: await db.user.update({ where: { id: actor.userId }, data: { locale }, select }) });
});
