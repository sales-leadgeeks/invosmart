import { NextResponse } from "next/server";

import { readJson, workspaceRoute } from "@/lib/api/workspace-route";
import { db } from "@/lib/db";
import { notFoundError } from "@/lib/errors";
import { deleteQuote, QuoteInputSchema, updateQuote } from "@/lib/quotes/service";

type Params = { id: string };

export const GET = workspaceRoute<Params>({ permission: "read", bucket: "quotes" }, async ({ params, organizationId }) => {
  const quote = await db.quote.findFirst({ where: { id: params.id, organizationId: organizationId ?? "" } });
  if (!quote) throw notFoundError("Quote");
  return NextResponse.json({ data: quote });
});

export const PUT = workspaceRoute<Params>({ permission: "write", bucket: "quotes" }, async ({ request, actor, params }) =>
  NextResponse.json({ data: await updateQuote(db, actor, params.id, await readJson(request, QuoteInputSchema)) }),
);

export const DELETE = workspaceRoute<Params>({ permission: "write", bucket: "quotes" }, async ({ actor, params }) => {
  await deleteQuote(db, actor, params.id);
  return new NextResponse(null, { status: 204 });
});
