import { NextResponse } from "next/server";
import { z } from "zod";

import { accountRoute } from "@/lib/api/account-route";
import { readJson } from "@/lib/api/workspace-route";
import { renewRecoveryCodes } from "@/lib/auth/two-factor";
import { db } from "@/lib/db";

const PasswordSchema = z.object({ password: z.string().min(1).max(1_000) }).strict();

/** Replaces the recovery codes. The new ones are only in this answer. */
export const POST = accountRoute("account-password", async ({ request, actor }) => {
  const { password } = await readJson(request, PasswordSchema);
  return NextResponse.json({ data: { recoveryCodes: await renewRecoveryCodes(db, actor, password) } });
});
