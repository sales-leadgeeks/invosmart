import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import type { MessageKey, Translate } from "@/lib/i18n/core";
import type { Formatter } from "@/lib/i18n/format";
import type { TimelineEntry } from "@/lib/invoices/timeline";
import { formatMoney } from "@/lib/money";

type InvoiceTimelineProps = { entries: TimelineEntry[]; currency: string; t: Translate; format: Formatter };

/** The part of an event worth reading: an amount, a recipient, a reason. */
const detail = ({ type, data }: TimelineEntry, currency: string): string => {
  const amount = typeof data.amount === "number" ? formatMoney(data.amount, currency) : null;
  const previous =
    type === "REVISED" && typeof data.previousTotal === "number" ? formatMoney(data.previousTotal, String(data.previousCurrency ?? currency)) : null;
  return [amount, previous, data.number, data.to, data.reason].filter((value) => typeof value === "string" && value !== "").join(" · ");
};

export function InvoiceTimeline({ entries, currency, t, format }: InvoiceTimelineProps) {
  return (
    <Card>
      <CardHeader title={t("invoices.timeline.title")} />
      <CardBody>
        <ol className="flex flex-col gap-4">
          {entries.map((entry) => {
            const text = detail(entry, currency);
            return (
              <li key={entry.id} className="relative border-l border-line pl-4 text-sm">
                <span aria-hidden className="absolute -left-1 top-1.5 size-2 rounded-full bg-muted" />
                <p className="font-medium">{t(`invoices.timeline.${entry.type}` as MessageKey)}</p>
                {text ? <p className="break-words text-muted">{text}</p> : null}
                <p className="text-xs text-muted">{[format.dateTime(entry.at), entry.actor].filter(Boolean).join(" · ")}</p>
              </li>
            );
          })}
        </ol>
      </CardBody>
    </Card>
  );
}
