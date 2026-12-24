import { NextResponse } from "next/server";

import { assertLink, shareRoute } from "@/lib/api/share-route";
import { readJson } from "@/lib/api/workspace-route";
import { db } from "@/lib/db";
import { ClientDecisionSchema, decideAsClient } from "@/lib/quotes/service";
import { isQuoteToken } from "@/lib/quotes/share";
import { assertLinkSecretConfigured } from "@/lib/signed-links";

/**
 * The client accepts or declines a quote. The signed token in the body is the
 * only authority, which is why this path is on the CSRF exemption list in
 * lib/security/csrf.ts. The path is fixed because that list is exact.
 */
export const POST = shareRoute({ bucket: "share-quote-decision" }, async ({ request, ipAddress }) => {
  const { quoteId, token, ...input } = await readJson(request, ClientDecisionSchema);
  assertLinkSecretConfigured();
  assertLink(isQuoteToken(quoteId, token), "Quote");
  const { status, decidedAt } = await decideAsClient(db, { id: quoteId, ...input, ipAddress });
  return NextResponse.json({ data: { status, decidedAt } });
});
