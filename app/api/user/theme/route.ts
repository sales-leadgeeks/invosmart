import { NextResponse } from "next/server";

import { accountRoute } from "@/lib/api/account-route";
import { readJson } from "@/lib/api/workspace-route";
import { db } from "@/lib/db";
import { ThemeUpdateSchema } from "@/lib/schemas";
import { DEFAULT_THEME, normalizeHex, type ThemeShape } from "@/lib/theme/colors";

const themeSelect = { themePrimary: true, themeMode: true } as const;

/** What the column holds until a theme is saved. Saved colors are in lower case. */
const NEVER_SAVED = "#6366F1";

const themeResponse = (user: { themePrimary: string | null; themeMode: string | null } | null) => {
  const theme: ThemeShape =
    !user?.themePrimary || user.themePrimary === NEVER_SAVED
      ? DEFAULT_THEME
      : { primary: normalizeHex(user.themePrimary, DEFAULT_THEME.primary), mode: user.themeMode === "dark" ? "dark" : "light" };
  return NextResponse.json({ data: theme });
};

export const GET = accountRoute("theme", async ({ actor }) =>
  themeResponse(await db.user.findUnique({ where: { id: actor.userId }, select: themeSelect })),
);

export const PUT = accountRoute("theme", async ({ request, actor }) => {
  const data = await readJson(request, ThemeUpdateSchema);
  const where = { id: actor.userId };
  const saved = await db.user.findUnique({ where, select: themeSelect });
  // Someone who only changes the mode keeps the color they see, which the column does not hold yet.
  const seen = saved?.themePrimary === NEVER_SAVED ? { themePrimary: DEFAULT_THEME.primary, themeMode: DEFAULT_THEME.mode } : {};
  return themeResponse(await db.user.update({ where, data: { ...seen, ...data }, select: themeSelect }));
});
