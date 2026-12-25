import type { MessageKey } from "@/lib/i18n/core";

/** Methods a person can choose when recording a payment. */
export const PAYMENT_METHODS = ["bank_transfer", "cash", "card", "ewallet", "qris", "other"] as const;
export type PaymentMethod = (typeof PAYMENT_METHODS)[number];

const PROVIDERS = ["stripe", "midtrans"] as const;

/** The name of a stored method, or null for one a provider named itself, such as "gopay". */
export const paymentMethodKey = (method: string | null | undefined): MessageKey | null => {
  if (!method) return null;
  if ((PAYMENT_METHODS as readonly string[]).includes(method)) return `payments.methods.${method as PaymentMethod}`;
  if ((PROVIDERS as readonly string[]).includes(method)) return `payments.providers.${method as (typeof PROVIDERS)[number]}`;
  return null;
};
