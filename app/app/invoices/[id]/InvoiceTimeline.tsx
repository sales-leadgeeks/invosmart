import { Section, SectionHeader } from "@/components/ui/Section";
import type { MessageKey, Translate } from "@/lib/i18n/core";
import type { Formatter } from "@/lib/i18n/format";
import type { TimelineEntry } from "@/lib/invoices/timeline";
import { formatMoney } from "@/lib/money";

type InvoiceTimelineProps = { entries: TimelineEntry[]; currency: string; t: Translate; format: Formatter };

/** The parts of an event worth reading: an amount, a recipient, a reason. */
const details = ({ type, data }: TimelineEntry, currency: string): string[] => {
  const amount = typeof data.amount === "number" ? formatMoney(data.amount, currency) : null;
  const previous =
    type === "REVISED" && typeof data.previousTotal === "number" ? formatMoney(data.previousTotal, String(data.previousCurrency ?? currency)) : null;
  return [amount, previous, data.number, data.to, data.reason].filter((value): value is string => typeof value === "string" && value !== "");
};

export function InvoiceTimeline({ entries, currency, t, format }: InvoiceTimelineProps) {
  return (
    <Section sunk>
      <SectionHeader title={t("invoices.timeline.title")} />
      <ol className="divide-y divide-line">
        {entries.map((entry) => (
          <li key={entry.id} className="py-2.5 first:pt-0">
            <p className="font-semibold">{t(`invoices.timeline.${entry.type}` as MessageKey)}</p>
            {details(entry, currency).map((text) => (
              <p key={text} className="break-words">
                {text}
              </p>
            ))}
            <p className="type-label">{format.dateTime(entry.at)}</p>
            {entry.actor ? <p className="type-label">{entry.actor}</p> : null}
          </li>
        ))}
      </ol>
    </Section>
  );
}
