import { NextResponse } from "next/server";

import { accountRoute } from "@/lib/api/account-route";
import { resendConfirmation } from "@/lib/auth/account";
import { db } from "@/lib/db";

/** Sends the confirmation link for the current address again. */
export const POST = accountRoute("account", async ({ actor }) => {
  await resendConfirmation(db, actor);
  return NextResponse.json({ ok: true });
});
