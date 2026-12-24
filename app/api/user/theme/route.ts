import { NextResponse } from "next/server";

import { accountRoute } from "@/lib/api/account-route";
import { readJson } from "@/lib/api/workspace-route";
import { db } from "@/lib/db";
import { ThemeUpdateSchema } from "@/lib/schemas";
import { DEFAULT_THEME, normalizeHex, type ThemeShape } from "@/lib/theme/colors";

const themeSelect = { themePrimary: true, themeMode: true } as const;

const themeResponse = (user: { themePrimary: string | null; themeMode: string | null } | null) => {
  const theme: ThemeShape = {
    primary: normalizeHex(user?.themePrimary, DEFAULT_THEME.primary),
    mode: user?.themeMode === "light" ? "light" : "dark",
  };
  return NextResponse.json({ data: theme });
};

export const GET = accountRoute("theme", async ({ actor }) =>
  themeResponse(await db.user.findUnique({ where: { id: actor.userId }, select: themeSelect })),
);

export const PUT = accountRoute("theme", async ({ request, actor }) => {
  const data = await readJson(request, ThemeUpdateSchema);
  return themeResponse(await db.user.update({ where: { id: actor.userId }, data, select: themeSelect }));
});
