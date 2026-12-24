import { checkClientImport, importClients } from "@/lib/import/clients";
import { CLIENT_FIELDS } from "@/lib/import/fields";
import { importRoute } from "@/lib/import/route";

export const maxDuration = 60;

/** Clients from a CSV file: preview the columns, check without writing, then import. */
export const POST = importRoute({ fields: CLIENT_FIELDS, check: checkClientImport, run: importClients });
