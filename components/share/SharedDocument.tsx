import type { ReactNode } from "react";

import { DocumentLines } from "@/components/documents/DocumentLines";
import { TotalsList } from "@/components/documents/TotalsList";
import { AmountCard } from "@/components/ui/AmountCard";
import { cn } from "@/lib/cn";
import type { Translate } from "@/lib/i18n";
import { readLineItems, type StoredDocument } from "@/lib/invoices/documents";
import type { Issuer } from "@/lib/invoices/issuer";
import { formatMoney } from "@/lib/money";
import { readTaxLines } from "@/lib/tax";

type SharedDocumentProps = {
  t: Translate;
  issuer: Issuer;
  /** "Invoice" or "Quote". */
  title: string;
  number: string;
  /** "Bill to" or "For". */
  recipientLabel: string;
  badge: ReactNode;
  recipient: string;
  facts: Array<[string, string]>;
  document: StoredDocument & { discount: number; total: number; notes: string | null };
  settlement?: { paid: number; credited: number; balance: number };
  howToPay?: string | null;
  /** The recipient can still pay it here, or answer it. */
  answer: boolean;
  /** "Paid", next to the amount. */
  stamp?: ReactNode;
  /** Payment, answer, downloads. */
  children?: ReactNode;
};

/** The page around a link to one document, for someone without an account. */
export function SharedPage({ t, children }: { t: Translate; children: ReactNode }) {
  return (
    <div className="ls-ground min-h-dvh overflow-x-clip">
      <main className="mx-auto max-w-4xl px-3 py-6 sm:px-8 sm:py-12">
        {children}
        <p className="type-label mt-10 px-2">{t("share.poweredBy")}</p>
      </main>
    </div>
  );
}

/** Who sent it, as on a letterhead. */
export const Letterhead = ({ issuer }: { issuer: Issuer }) => (
  <address className="not-italic">
    <p className="text-lg font-bold">{issuer.name}</p>
    {issuer.address ? <p className="whitespace-pre-line text-muted">{issuer.address}</p> : null}
  </address>
);

/** An invoice or quote as its recipient reads it, and below it, on the night panel, what they can do with it. */
export function SharedDocument({ t, issuer, title, number, recipientLabel, badge, recipient, facts, document, settlement, howToPay, answer, stamp, children }: SharedDocumentProps) {
  const open = settlement ? settlement.balance : document.total;
  const live = Boolean(howToPay) || answer;
  return (
    <SharedPage t={t}>
      <article className="ls-card p-3 sm:p-5">
        <header className="flex flex-wrap items-start justify-between gap-x-10 gap-y-6 px-2 pb-6 pt-3 sm:px-3">
          <Letterhead issuer={issuer} />
          <div className="sm:text-right">
            <h1 className="type-title">
              {title} <span className="whitespace-nowrap">{number}</span>
            </h1>
            <div className="mt-2 text-lg">{badge}</div>
          </div>
        </header>

        <AmountCard label={t(settlement && open > 0 ? "invoices.balanceDue" : "invoices.total")} value={formatMoney(open > 0 ? open : document.total, document.currency)} aside={stamp}>
          <dl className="grid gap-x-8 gap-y-3 sm:grid-cols-[minmax(0,2fr)_minmax(0,1fr)_minmax(0,1fr)]">
            {[[recipientLabel, recipient], ...facts].map(([label, value]) => (
              <div key={label}>
                <dt className="text-sm">{label}</dt>
                <dd className="font-bold">{value}</dd>
              </div>
            ))}
          </dl>
        </AmountCard>

        <div className="mt-5">
          <DocumentLines items={readLineItems(document.items)} currency={document.currency} />
        </div>
        <TotalsList
          className="ml-auto mt-5 w-full max-w-xs px-2 pb-2 sm:px-3"
          document={{
            currency: document.currency,
            subtotal: document.subtotal,
            discount: document.discount,
            total: document.total,
            taxes: readTaxLines(document),
            taxInclusive: document.taxInclusive,
            settlement,
          }}
        />
        {document.notes ? <p className="max-w-[68ch] whitespace-pre-line px-2 pb-3 pt-4 sm:px-3">{document.notes}</p> : null}
      </article>

      <div className={cn(live ? "ls-night text-text" : "ls-well", "mt-7 grid items-start gap-7 p-5 sm:p-7", howToPay && "sm:grid-cols-2")}>
        {howToPay ? (
          <section>
            <h2 className="type-label">{t("pdf.howToPay")}</h2>
            <p className="mt-1 whitespace-pre-line break-words text-lg font-semibold">{howToPay}</p>
          </section>
        ) : null}
        <div className="flex min-w-0 flex-col gap-5">{children}</div>
      </div>
    </SharedPage>
  );
}
