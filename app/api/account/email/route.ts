import { NextResponse } from "next/server";
import { z } from "zod";

import { accountRoute } from "@/lib/api/account-route";
import { readJson } from "@/lib/api/workspace-route";
import { requestEmailChange } from "@/lib/auth/account";
import { db } from "@/lib/db";
import { EmailSchema } from "@/lib/schemas";

const ChangeSchema = z.object({ email: EmailSchema, password: z.string().min(1).max(1_000) }).strict();

/** Emails a link to the new address; the change happens when it is opened. */
export const PUT = accountRoute("account-password", async ({ request, actor }) => {
  await requestEmailChange(db, actor, await readJson(request, ChangeSchema));
  return NextResponse.json({ ok: true });
});
