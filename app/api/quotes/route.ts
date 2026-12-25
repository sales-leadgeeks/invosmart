import { NextResponse } from "next/server";

import { readJson, workspaceRoute } from "@/lib/api/workspace-route";
import { db } from "@/lib/db";
import { createQuote, listQuotes, parseQuoteListQuery, QuoteInputSchema } from "@/lib/quotes/service";
import { getDocumentDefaults } from "@/lib/tax";

export const GET = workspaceRoute({ permission: "read", bucket: "quotes" }, async ({ request, organizationId }) => {
  const query = parseQuoteListQuery(Object.fromEntries(request.nextUrl.searchParams));
  const { timeZone } = await getDocumentDefaults(db, organizationId);
  const { quotes, counts, pagination } = await listQuotes(db, organizationId ?? "", query, timeZone);
  return NextResponse.json({ data: quotes, counts, pagination });
});

export const POST = workspaceRoute({ permission: "write", bucket: "quotes" }, async ({ request, actor }) =>
  NextResponse.json({ data: await createQuote(db, actor, await readJson(request, QuoteInputSchema)) }, { status: 201 }),
);
