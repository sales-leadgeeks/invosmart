import type { Translate } from "@/lib/i18n/core";

/** What happened to the example invoice, as the history of a real one says it. */
export const ExampleHistory = ({ t }: { t: Translate }) => (
  <ol className="ls-glass w-full max-w-xs px-5 py-2">
    {[
      [t("invoices.timeline.EMAILED"), t("landing.example.sentOn")],
      [t("invoices.timeline.REMINDED"), t("landing.example.remindedOn")],
      [t("invoices.timeline.PAID"), t("landing.example.paidOn")],
    ].map(([event, date], index, all) => (
      <li key={event} className={`flex items-center gap-2.5 border-b border-line py-2.5 last:border-b-0 ${index === all.length - 1 ? "font-bold text-success" : ""}`}>
        <span className="flex-1">{event}</span>
        <span className="tabular-nums">{date}</span>
      </li>
    ))}
  </ol>
);
