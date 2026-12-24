import { fromApiAmount } from "@/lib/api-v1/invoices";
import { ApiPaymentCreateSchema, toApiPayment } from "@/lib/api-v1/resources";
import { apiCreateRoute, apiRoute, cursorPage } from "@/lib/api-v1/route";
import { db } from "@/lib/db";
import { notFoundError } from "@/lib/errors";
import { recordPayment } from "@/lib/invoices/ledger";

export const maxDuration = 30;

export const GET = apiRoute({ scopes: ["payments:read"], bucket: "payments:list" }, async ({ query, organizationId }) => {
  const invoiceId = query.get("invoiceId")?.slice(0, 64);
  const { rows, meta } = await cursorPage(query, ({ where, ...page }) =>
    db.payment.findMany({ where: { AND: [{ invoice: { organizationId } }, where, invoiceId ? { invoiceId } : {}] }, ...page }),
  );
  return { data: rows.map(toApiPayment), meta };
});

/** Records money that was received outside InvoSmart, up to the balance of the invoice. */
export const POST = apiCreateRoute({ scopes: ["payments:write"], bucket: "payments:create", schema: ApiPaymentCreateSchema }, async ({ actor, organizationId }, input) => {
  const invoice = await db.invoice.findFirst({ where: { id: input.invoiceId, organizationId }, select: { currency: true } });
  if (!invoice) throw notFoundError("Invoice");
  const { payment } = await recordPayment(db, actor, input.invoiceId, {
    amount: fromApiAmount(input.amount, invoice.currency, "amount"),
    paidAt: input.paidAt ? new Date(input.paidAt) : new Date(),
    method: input.method,
    note: input.note,
  });
  return toApiPayment(payment);
});
