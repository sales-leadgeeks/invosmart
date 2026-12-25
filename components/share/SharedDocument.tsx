import type { ReactNode } from "react";

import { DocumentLines } from "@/components/documents/DocumentLines";
import { TotalsList } from "@/components/documents/TotalsList";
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
    <main className="mx-auto min-h-dvh max-w-4xl overflow-x-clip px-5 py-8 sm:px-8 sm:py-14">
      {children}
      <p className="type-label mt-14">{t("share.poweredBy")}</p>
    </main>
  );
}

/** Who sent it, as on a letterhead. */
export const Letterhead = ({ issuer }: { issuer: Issuer }) => (
  <address className="not-italic">
    <p className="text-lg font-bold">{issuer.name}</p>
    {issuer.address ? <p className="whitespace-pre-line text-muted">{issuer.address}</p> : null}
  </address>
);

/** An invoice or quote as its recipient reads it: the original, and below the perforation what they do with it. */
export function SharedDocument({ t, issuer, title, number, recipientLabel, badge, recipient, facts, document, settlement, howToPay, answer, stamp, children }: SharedDocumentProps) {
  const open = settlement ? settlement.balance : document.total;
  return (
    <SharedPage t={t}>
      <header className="flex flex-wrap items-start justify-between gap-x-10 gap-y-6">
        <Letterhead issuer={issuer} />
        <div className="sm:text-right">
          <h1 className="type-title">
            {title} <span className="whitespace-nowrap">{number}</span>
          </h1>
          <div className="mt-1.5 text-lg">{badge}</div>
        </div>
      </header>

      <div className="mt-10 flex flex-wrap items-end justify-between gap-x-3 gap-y-6 sm:gap-x-10">
        <dl>
          <dt className="type-label">{t(settlement && open > 0 ? "invoices.balanceDue" : "invoices.total")}</dt>
          <dd className="type-figure mt-1">{formatMoney(open > 0 ? open : document.total, document.currency)}</dd>
        </dl>
        {stamp}
      </div>

      <dl className="mt-8 grid border-y border-edge sm:grid-cols-[minmax(0,2fr)_minmax(0,1fr)_minmax(0,1fr)]">
        {[[recipientLabel, recipient], ...facts].map(([label, value]) => (
          <div key={label} className="border-line py-2.5 max-sm:border-b max-sm:last:border-b-0 sm:border-l sm:px-3 sm:first:border-l-0 sm:first:pl-0">
            <dt className="type-label">{label}</dt>
            <dd className="font-semibold">{value}</dd>
          </div>
        ))}
      </dl>

      <div className="mt-8">
        <DocumentLines items={readLineItems(document.items)} currency={document.currency} />
      </div>
      <TotalsList
        className="ml-auto mt-4 w-full max-w-xs"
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
      {document.notes ? <p className="mt-8 max-w-[68ch] whitespace-pre-line">{document.notes}</p> : null}

      {/* The part to tear off and send back. A paid invoice has none. */}
      {howToPay || answer ? <div aria-hidden className="perforated-x relative left-1/2 mt-12 w-screen -translate-x-1/2" /> : null}
      <div className="mt-8 grid items-start gap-x-12 gap-y-6 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
        {howToPay ? (
          <section>
            <h2 className="type-label">{t("pdf.howToPay")}</h2>
            <p className="mt-1 whitespace-pre-line break-words text-lg font-semibold">{howToPay}</p>
          </section>
        ) : null}
        <div className="flex flex-col gap-5">{children}</div>
      </div>
    </SharedPage>
  );
}
