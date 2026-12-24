import { NextResponse } from "next/server";
import { z } from "zod";

import { accountRoute } from "@/lib/api/account-route";
import { readJson } from "@/lib/api/workspace-route";
import { changePassword } from "@/lib/auth/account";
import { db } from "@/lib/db";
import { NewPasswordSchema } from "@/lib/schemas";

const ChangeSchema = z.object({ currentPassword: z.string().min(1).max(1_000), newPassword: NewPasswordSchema }).strict();

/** Changes the password. Every session ends, so the client has to sign in again. */
export const PUT = accountRoute("account-password", async ({ request, actor }) => {
  await changePassword(db, actor, await readJson(request, ChangeSchema));
  return NextResponse.json({ ok: true });
});
