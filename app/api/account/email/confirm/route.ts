import { getServerSession } from "next-auth";
import { NextResponse } from "next/server";
import { z } from "zod";

import { publicRoute } from "@/lib/api/account-route";
import { readJson } from "@/lib/api/workspace-route";
import { confirmEmail } from "@/lib/auth/account";
import { db } from "@/lib/db";
import { authOptions } from "@/server/auth";

const ConfirmSchema = z.object({ token: z.string().min(1).max(200) });

/** Uses the link from a confirmation email. */
export const POST = publicRoute("auth", async ({ request, caller }) => {
  const { token } = await readJson(request, ConfirmSchema);
  const session = await getServerSession(authOptions);
  await confirmEmail(db, token, caller, session?.user?.id ?? null);
  return NextResponse.json({ ok: true });
});
