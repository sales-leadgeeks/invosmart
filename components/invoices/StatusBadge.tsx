"use client";

import { Badge, type Tone } from "@/components/ui/Card";
import { useTranslation } from "@/lib/i18n";
import type { InvoiceStatusValue } from "@/lib/schemas";

const TONES: Record<InvoiceStatusValue, Tone> = {
  DRAFT: "neutral",
  SENT: "info",
  PAID: "success",
  UNPAID: "warning",
  OVERDUE: "danger",
  VOID: "neutral",
};

/** `partiallyPaid` adds what the status alone does not say about an open invoice. */
export function StatusBadge({ status, partiallyPaid = false }: { status: InvoiceStatusValue; partiallyPaid?: boolean }) {
  const { t } = useTranslation();
  if (partiallyPaid && ["SENT", "UNPAID"].includes(status)) return <Badge tone="warning">{t("invoices.partiallyPaid")}</Badge>;
  return <Badge tone={TONES[status]}>{t(`invoices.status.${status.toLowerCase() as Lowercase<InvoiceStatusValue>}`)}</Badge>;
}
