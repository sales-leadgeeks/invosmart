import { NextResponse } from "next/server";
import { z } from "zod";

import { readJson, workspaceRoute } from "@/lib/api/workspace-route";
import { db } from "@/lib/db";
import { markQuoteSent } from "@/lib/quotes/service";

const StatusSchema = z.object({ status: z.literal("SENT") }).strict();

/** Issues a draft that the member sends themselves, for example in a chat. */
export const PATCH = workspaceRoute<{ id: string }>({ permission: "write", bucket: "quotes" }, async ({ request, actor, params }) => {
  await readJson(request, StatusSchema);
  return NextResponse.json({ data: await markQuoteSent(db, actor, params.id) });
});
