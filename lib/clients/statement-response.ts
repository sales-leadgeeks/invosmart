import type { Db } from "@/lib/db";
import { documentTimeZone } from "@/lib/invoices/issuer";
import { pdfResponse } from "@/lib/invoices/pdf";

import { portalScope, type PortalClient } from "./portal";
import { loadStatement, parseStatementQuery } from "./statement";
import { renderStatementPdf } from "./statement-pdf";

/** The statement PDF, for a member and for the client alike. */
export const statementResponse = async (db: Db, client: PortalClient, params: URLSearchParams): Promise<Response> => {
  const timeZone = documentTimeZone(client);
  const query = parseStatementQuery(Object.fromEntries(params), { currency: client.currency, timeZone });
  const statement = await loadStatement(db, portalScope(client), client.id, query, timeZone);
  return pdfResponse(await renderStatementPdf(client, statement), `statement-${query.currency}-${query.from}-${query.to}.pdf`);
};
