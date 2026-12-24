import { NextResponse } from "next/server";

import { workspaceRoute } from "@/lib/api/workspace-route";
import { db } from "@/lib/db";
import { revokeInvitation } from "@/lib/team/members";

/** Ends an invitation that was not accepted yet; its link stops working. */
export const DELETE = workspaceRoute<{ id: string; invitationId: string }>(
  { permission: "manage_members", bucket: "invitations", maxRequests: 30, workspaceParam: "id" },
  async ({ actor, params }) => {
    await revokeInvitation(db, { ...actor, organizationId: params.id }, params.invitationId);
    return new NextResponse(null, { status: 204 });
  },
);
