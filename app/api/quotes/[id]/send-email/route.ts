import { NextResponse } from "next/server";
import { z } from "zod";

import { readOptionalJson, workspaceRoute } from "@/lib/api/workspace-route";
import { db } from "@/lib/db";
import { sendQuote } from "@/lib/quotes/document";

const SendSchema = z.object({
  /** Omitted: the client's address. */
  to: z.string().max(320).optional(),
});

export const POST = workspaceRoute<{ id: string }>({ permission: "write", bucket: "quote-send-email" }, async ({ request, actor, params }) => {
  const { to } = await readOptionalJson(request, SendSchema);
  return NextResponse.json({ data: await sendQuote(db, actor, params.id, to) });
});
