import { NextResponse } from "next/server";
import { z } from "zod";

import { accountRoute } from "@/lib/api/account-route";
import { readJson } from "@/lib/api/workspace-route";
import { updateAccountName } from "@/lib/auth/account";
import { db } from "@/lib/db";
import { PersonNameSchema } from "@/lib/schemas";

const AccountSchema = z.object({ name: PersonNameSchema }).strict();

export const PATCH = accountRoute("account", async ({ request, actor }) => {
  const { name } = await readJson(request, AccountSchema);
  await updateAccountName(db, actor, name);
  return NextResponse.json({ ok: true });
});
