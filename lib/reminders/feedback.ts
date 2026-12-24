import type { DbTx } from "@/lib/db";
import { publish } from "@/lib/events/publish";
import type { InvoiceDeliveryStatus } from "@/lib/invoice-delivery";
import { publishFailedReminder, reconcileOccurrence } from "./deliver";

/** Reported by the provider after it accepted a message. */
export type DeliveryFeedback = "delivered" | "undeliverable";

/**
 * Updates the reminder delivery with this provider message id, if there is one.
 * "Sent" only meant that the provider took the message; a bounce makes it FAILED.
 */
export const applyReminderFeedback = async (
  tx: DbTx,
  { providerRef, feedback, errorCode, message, at }: { providerRef: string; feedback: DeliveryFeedback; errorCode?: string; message?: string; at: Date },
): Promise<boolean> => {
  const delivery = await tx.invoiceReminderDelivery.findFirst({
    where: { providerRef },
    include: { occurrence: { select: { id: true, organizationId: true, invoice: { select: { id: true, number: true, client: true } } } } },
  });
  if (!delivery) return false;
  if (feedback === "delivered") {
    await tx.invoiceReminderDelivery.updateMany({ where: { id: delivery.id, deliveredAt: null }, data: { deliveredAt: at } });
    return true;
  }
  const { count } = await tx.invoiceReminderDelivery.updateMany({
    where: { id: delivery.id, status: "SENT" },
    data: { status: "FAILED", errorCode: errorCode ?? "undeliverable", errorMessage: message?.slice(0, 240) ?? null },
  });
  if (count === 0) return true;
  await reconcileOccurrence(tx, delivery.occurrence.id, at);
  const { organizationId, invoice } = delivery.occurrence;
  await publishFailedReminder(tx, { organizationId, invoice }, delivery);
  return true;
};

const PROBLEMS: Partial<Record<InvoiceDeliveryStatus, "bounced" | "complained">> = { bounced: "bounced", suppressed: "bounced", complained: "complained" };

type ClientRef = { id: string; name: string; email: string | null; emailProblem: string | null; organizationId: string | null };

/**
 * Remembers on the client that its address does not work, or works again.
 * Automatic email stops meanwhile: repeated bounces and complaints harm the
 * sender's reputation, and with it everyone's delivery.
 */
export const updateClientEmailHealth = async (
  tx: DbTx,
  client: ClientRef,
  { status, recipient, permanent = true }: { status: InvoiceDeliveryStatus; recipient: string | undefined; permanent?: boolean },
): Promise<void> => {
  // The address may have been corrected since the message was sent.
  if (!client.email || client.email.toLowerCase() !== recipient?.toLowerCase()) return;
  const problem = permanent ? PROBLEMS[status] : undefined;
  if (status === "delivered" && client.emailProblem === "bounced") {
    await tx.client.update({ where: { id: client.id }, data: { emailProblem: null } });
    return;
  }
  if (!problem || client.emailProblem) return;
  await tx.client.update({ where: { id: client.id }, data: { emailProblem: problem } });
  if (client.organizationId) {
    await publish(tx, client.organizationId, [
      { id: `email_${client.id}_${recipient}_${problem}`, notification: { type: "emailBounced", href: `/app/clients/${client.id}`, data: { client: client.name } } },
    ]);
  }
};

