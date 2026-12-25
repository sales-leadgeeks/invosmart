import { NextResponse } from "next/server";

import { accountRoute } from "@/lib/api/account-route";
import { signOutEverywhere } from "@/lib/auth/account";
import { db } from "@/lib/db";

/** Signs out every session of the account, the current one included. */
export const DELETE = accountRoute("account", async ({ actor }) => {
  await signOutEverywhere(db, actor);
  return NextResponse.json({ ok: true });
});
