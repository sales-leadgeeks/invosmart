import { INVOICE_FIELDS } from "@/lib/import/fields";
import { checkInvoiceImport, importInvoices } from "@/lib/import/invoices";
import { importRoute } from "@/lib/import/route";

export const maxDuration = 60;

/** Invoices from a CSV file, one row per line item: preview the columns, check without writing, then import. */
export const POST = importRoute({ fields: INVOICE_FIELDS, check: checkInvoiceImport, run: importInvoices });
