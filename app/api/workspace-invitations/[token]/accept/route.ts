import type { NextRequest } from "next/server";
import { NextResponse } from "next/server";

import { accountRoute } from "@/lib/api/account-route";
import { db } from "@/lib/db";
import { acceptInvitation } from "@/lib/team/members";

/** The signed-in person joins the workspace the link is for. */
export const POST = async (request: NextRequest, { params }: { params: Promise<{ token: string }> }) => {
  const { token } = await params;
  return accountRoute("invitations", async ({ actor }) => NextResponse.json({ data: await acceptInvitation(db, actor, token) }))(request);
};
