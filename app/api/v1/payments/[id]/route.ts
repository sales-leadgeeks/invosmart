import { toApiPayment } from "@/lib/api-v1/resources";
import { apiRoute } from "@/lib/api-v1/route";
import { db } from "@/lib/db";
import { notFoundError } from "@/lib/errors";
import { removePayment } from "@/lib/invoices/ledger";

type Params = { id: string };

const find = async (id: string, organizationId: string) => {
  const payment = await db.payment.findFirst({ where: { id, invoice: { organizationId } } });
  if (!payment) throw notFoundError("Payment");
  return payment;
};

export const GET = apiRoute<Params>({ scopes: ["payments:read"], bucket: "payments:detail" }, async ({ params, organizationId }) => ({
  data: toApiPayment(await find(params.id, organizationId)),
}));

/** Undoes an entry that was recorded by mistake; online payments are refunded at the provider. */
export const DELETE = apiRoute<Params>({ scopes: ["payments:write"], bucket: "payments:delete" }, async ({ params, organizationId, actor }) => {
  const { invoiceId } = await find(params.id, organizationId);
  await removePayment(db, actor, invoiceId, params.id);
  return null;
});
