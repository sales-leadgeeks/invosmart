"use client";

import { Mark } from "@/components/ui/Mark";
import { cn } from "@/lib/cn";
import { useTranslation } from "@/lib/i18n";
import type { InvoiceStatusValue } from "@/lib/schemas";

const INKS: Record<InvoiceStatusValue, string> = {
  DRAFT: "text-primary-ink",
  SENT: "text-primary-ink",
  PAID: "text-success",
  UNPAID: "text-primary-ink",
  OVERDUE: "text-danger",
  VOID: "text-primary-ink",
};

type StatusBadgeProps = { status: InvoiceStatusValue; total: number; paid: number; credited: number; className?: string };

/** The state of an invoice: its word, and a box that fills with what was settled. */
export function StatusBadge({ status, total, paid, credited, className }: StatusBadgeProps) {
  const { t } = useTranslation();
  // The state alone does not say that part of an open invoice was paid.
  const partly = paid > 0 && ["SENT", "UNPAID"].includes(status);
  return (
    <span className={cn("inline-flex items-center gap-1.5 whitespace-nowrap font-semibold [font-stretch:92%]", partly ? "text-warning" : INKS[status], className)}>
      <Mark kind={status === "DRAFT" ? "draft" : status === "VOID" ? "void" : "open"} share={status === "PAID" ? 1 : status === "VOID" || total === 0 ? 0 : (paid + credited) / total} />
      {partly ? t("invoices.partiallyPaid") : t(`invoices.status.${status.toLowerCase() as Lowercase<InvoiceStatusValue>}`)}
    </span>
  );
}
