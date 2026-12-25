import { logger } from "@/lib/logger";

const allowList = (): string[] =>
  (process.env.ONLINE_PAYMENT_WORKSPACE_IDS ?? "")
    .split(",")
    .map((id) => id.trim())
    .filter(Boolean);

/**
 * Whether clients of this workspace may pay online. The money always arrives in
 * the Midtrans and Stripe accounts of whoever runs the server, so they name the
 * workspaces it is meant for. Webhooks do not ask: a payment that was already
 * started is still recorded.
 */
export const takesOnlinePayments = (organizationId: string | null): boolean => {
  const allowed = allowList();
  return allowed.includes("*") || (organizationId !== null && allowed.includes(organizationId));
};

/** Called once when the server starts: keys without a workspace look like a broken setup. */
export const warnAboutPaymentConfig = () => {
  const hasKey = Boolean(process.env.STRIPE_SECRET_KEY?.trim() || process.env.MIDTRANS_SERVER_KEY?.trim());
  if (hasKey && allowList().length === 0) {
    logger.warn("Payment provider keys are set, but ONLINE_PAYMENT_WORKSPACE_IDS is empty: no workspace can take online payments.");
  }
};
