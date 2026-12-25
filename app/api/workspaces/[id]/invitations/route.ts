import { NextResponse } from "next/server";

import { readJson, workspaceRoute } from "@/lib/api/workspace-route";
import { db } from "@/lib/db";
import { createInvitation, InvitationSchema } from "@/lib/team/members";

type Params = { id: string };
const options = { permission: "manage_members", bucket: "invitations", maxRequests: 30, workspaceParam: "id" } as const;

export const GET = workspaceRoute<Params>(options, async ({ params }) =>
  NextResponse.json({
    data: await db.workspaceInvitation.findMany({
      where: { organizationId: params.id },
      orderBy: { createdAt: "desc" },
      take: 100,
      select: { id: true, email: true, role: true, expiresAt: true, acceptedAt: true, revokedAt: true, createdAt: true },
    }),
  }),
);

/** The answer is the only time the token of the link can be read. */
export const POST = workspaceRoute<Params>(options, async ({ request, actor, params }) => {
  const { invitation, token } = await createInvitation(db, { ...actor, organizationId: params.id }, await readJson(request, InvitationSchema));
  return NextResponse.json({ data: { ...invitation, token } }, { status: 201 });
});
