import { assertLink, shareRoute } from "@/lib/api/share-route";
import { openPortal } from "@/lib/clients/portal";
import { statementResponse } from "@/lib/clients/statement-response";
import { db } from "@/lib/db";

export const GET = shareRoute<{ id: string }>({ bucket: "share-pdf" }, async ({ request, params }) => {
  const query = request.nextUrl.searchParams;
  const client = await openPortal(db, params.id, query.get("token"));
  assertLink(client !== null, "Client");
  return statementResponse(db, client, query);
});
