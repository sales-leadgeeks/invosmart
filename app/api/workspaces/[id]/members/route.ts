import { NextResponse } from "next/server";

import { workspaceRoute } from "@/lib/api/workspace-route";
import { db } from "@/lib/db";

export const GET = workspaceRoute<{ id: string }>({ permission: "read", bucket: "members", workspaceParam: "id" }, async ({ params }) =>
  NextResponse.json({
    data: await db.membership.findMany({
      where: { organizationId: params.id },
      include: { user: { select: { id: true, name: true, email: true } } },
      orderBy: { createdAt: "asc" },
    }),
  }),
);
