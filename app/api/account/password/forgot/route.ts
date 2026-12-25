import { NextResponse } from "next/server";
import { z } from "zod";

import { publicRoute } from "@/lib/api/account-route";
import { readJson } from "@/lib/api/workspace-route";
import { requestPasswordReset } from "@/lib/auth/account";
import { db } from "@/lib/db";
import { EmailSchema } from "@/lib/schemas";

const ForgotSchema = z.object({ email: EmailSchema });

/** Answers the same whether or not the address has an account. */
export const POST = publicRoute("auth", async ({ request, caller }) => {
  const { email } = await readJson(request, ForgotSchema);
  requestPasswordReset(db, email, caller);
  return NextResponse.json({ ok: true });
});
