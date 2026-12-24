import { NextResponse } from "next/server";

import { publicRoute } from "@/lib/api/account-route";
import { readJson } from "@/lib/api/workspace-route";
import { registerAccount } from "@/lib/auth/account";
import { db } from "@/lib/db";
import { RegisterSchema } from "@/lib/schemas";

/** Longer than registering takes, so an address that already has an account does not answer faster. */
const ANSWER_AFTER_MS = 300;

export const POST = publicRoute("auth", async ({ request, caller }) => {
  const input = await readJson(request, RegisterSchema);
  await Promise.all([registerAccount(db, input, caller), new Promise((resolve) => setTimeout(resolve, ANSWER_AFTER_MS))]);
  return NextResponse.json({ ok: true }, { status: 201 });
});
