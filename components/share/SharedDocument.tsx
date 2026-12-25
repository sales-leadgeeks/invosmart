import type { ReactNode } from "react";

import { DocumentLines } from "@/components/documents/DocumentLines";
import { TotalsList } from "@/components/documents/TotalsList";
import { Card, CardBody } from "@/components/ui/Card";
import type { Translate } from "@/lib/i18n";
import { readLineItems, type StoredDocument } from "@/lib/invoices/documents";
import type { Issuer } from "@/lib/invoices/issuer";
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
  /** Payment, answer, downloads. */
  children?: ReactNode;
};

/** The page around a link to one document, for someone without an account. */
export function SharedPage({ t, children }: { t: Translate; children: ReactNode }) {
  return (
    <main className="mx-auto min-h-dvh max-w-3xl px-4 py-8 sm:py-12">
      {children}
      <p className="mt-4 text-center text-xs text-muted">{t("share.poweredBy")}</p>
    </main>
  );
}

/** An invoice or quote as its recipient reads it. */
export function SharedDocument({ t, issuer, title, number, recipientLabel, badge, recipient, facts, document, settlement, howToPay, children }: SharedDocumentProps) {
  return (
    <SharedPage t={t}>
      <Card>
        <CardBody className="flex flex-wrap items-start justify-between gap-4 border-b border-line">
          <div className="min-w-0">
            <p className="font-semibold">{issuer.name}</p>
            {issuer.address ? <p className="whitespace-pre-line text-sm text-muted">{issuer.address}</p> : null}
            <h1 className="mt-4 text-2xl">
              {title} <span className="whitespace-nowrap">{number}</span>
            </h1>
          </div>
          {badge}
        </CardBody>
        <CardBody>
          <dl className="grid gap-4 text-sm sm:grid-cols-3">
            {[[recipientLabel, recipient], ...facts].map(([label, value]) => (
              <div key={label}>
                <dt className="text-muted">{label}</dt>
                <dd className="font-medium">{value}</dd>
              </div>
            ))}
          </dl>
        </CardBody>
        <DocumentLines items={readLineItems(document.items)} currency={document.currency} />
        <CardBody className="flex justify-end border-t border-line">
          <TotalsList
            className="w-full max-w-xs"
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
        </CardBody>
        {howToPay ? (
          <CardBody className="border-t border-line text-sm">
            <h2 className="text-sm text-muted">{t("pdf.howToPay")}</h2>
            <p className="mt-1 whitespace-pre-line break-words">{howToPay}</p>
          </CardBody>
        ) : null}
        {document.notes ? <CardBody className="whitespace-pre-line border-t border-line text-sm">{document.notes}</CardBody> : null}
        {children}
      </Card>
    </SharedPage>
  );
}
