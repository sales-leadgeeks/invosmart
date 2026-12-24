import { NextResponse } from "next/server";
import { z } from "zod";

import { publicRoute } from "@/lib/api/account-route";
import { readJson } from "@/lib/api/workspace-route";
import { resetPassword } from "@/lib/auth/account";
import { rememberDevice } from "@/lib/auth/known-device";
import { db } from "@/lib/db";
import { NewPasswordSchema } from "@/lib/schemas";

const ResetSchema = z.object({ token: z.string().min(1).max(200), password: NewPasswordSchema });

export const POST = publicRoute("auth", async ({ request, caller }) => {
  const { token, password } = await readJson(request, ResetSchema);
  // The inbox proved who this is, so guesses by others must not block the sign-in that follows.
  await rememberDevice(await resetPassword(db, token, password, caller));
  return NextResponse.json({ ok: true });
});
