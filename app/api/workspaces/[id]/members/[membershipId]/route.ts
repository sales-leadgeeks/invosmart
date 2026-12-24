import { NextResponse } from "next/server";
import { z } from "zod";

import { readJson, workspaceRoute } from "@/lib/api/workspace-route";
import { db } from "@/lib/db";
import { AssignableRole, changeMemberRole, removeMember } from "@/lib/team/members";

type Params = { id: string; membershipId: string };
const options = { permission: "manage_members", bucket: "members", maxRequests: 30, workspaceParam: "id" } as const;

export const PATCH = workspaceRoute<Params>(options, async ({ request, actor, params }) => {
  const { role } = await readJson(request, z.object({ role: AssignableRole }));
  return NextResponse.json({ data: await changeMemberRole(db, { ...actor, organizationId: params.id }, params.membershipId, role) });
});

export const DELETE = workspaceRoute<Params>(options, async ({ actor, params }) => {
  await removeMember(db, { ...actor, organizationId: params.id }, params.membershipId);
  return NextResponse.json({ success: true });
});
