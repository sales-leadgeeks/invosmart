import { Badge, type Tone } from "@/components/ui/Card";
import { useTranslation } from "@/lib/i18n";
import type { InvoiceStatusValue } from "@/lib/schemas";

const TONES: Record<InvoiceStatusValue, Tone> = {
  DRAFT: "neutral",
  SENT: "info",
  PAID: "success",
  UNPAID: "warning",
  OVERDUE: "danger",
};

export function StatusBadge({ status }: { status: InvoiceStatusValue }) {
  const { t } = useTranslation();
  return <Badge tone={TONES[status]}>{t(`invoices.status.${status.toLowerCase() as Lowercase<InvoiceStatusValue>}`)}</Badge>;
}
