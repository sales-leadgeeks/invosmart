import { NextResponse } from "next/server";

import { readJson, workspaceRoute } from "@/lib/api/workspace-route";
import { db } from "@/lib/db";
import { recordDecision, RecordDecisionSchema } from "@/lib/quotes/service";

/** Records an answer the client gave outside the app. */
export const POST = workspaceRoute<{ id: string }>({ permission: "write", bucket: "quotes" }, async ({ request, actor, params }) =>
  NextResponse.json({ data: await recordDecision(db, actor, params.id, await readJson(request, RecordDecisionSchema)) }),
);
