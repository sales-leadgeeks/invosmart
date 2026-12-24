import { NextResponse } from "next/server";
import { z } from "zod";

import { accountRoute } from "@/lib/api/account-route";
import { readJson } from "@/lib/api/workspace-route";
import { disableTwoFactor, enableTwoFactor, startTwoFactor } from "@/lib/auth/two-factor";
import { db } from "@/lib/db";

const PasswordSchema = z.object({ password: z.string().min(1).max(1_000) }).strict();
const CodeSchema = z.object({ code: z.string().trim().min(1).max(40) }).strict();

/** Starts the set-up: the secret for the authenticator app, also as a QR code. */
export const POST = accountRoute("account-password", async ({ request, actor }) => {
  const { password } = await readJson(request, PasswordSchema);
  return NextResponse.json({ data: await startTwoFactor(db, actor, password) });
});

/** Turns two-factor on with a first code. The recovery codes are only in this answer. */
export const PUT = accountRoute("account-password", async ({ request, actor }) => {
  const { code } = await readJson(request, CodeSchema);
  return NextResponse.json({ data: { recoveryCodes: await enableTwoFactor(db, actor, code) } });
});

export const DELETE = accountRoute("account-password", async ({ request, actor }) => {
  const { password } = await readJson(request, PasswordSchema);
  await disableTwoFactor(db, actor, password);
  return NextResponse.json({ ok: true });
});
