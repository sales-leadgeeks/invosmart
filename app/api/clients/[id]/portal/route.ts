import { NextResponse } from "next/server";

import { workspaceRoute } from "@/lib/api/workspace-route";
import { resetPortalLink } from "@/lib/clients/portal";
import { db } from "@/lib/db";

/** Ends the client's portal links and answers with a new one. */
export const POST = workspaceRoute<{ id: string }>({ permission: "write", bucket: "client-portal" }, async ({ actor, params }) =>
  NextResponse.json({ data: { url: await resetPortalLink(db, actor, params.id) } }),
);
