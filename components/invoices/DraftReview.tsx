"use client";

import { InvoiceEditor } from "@/components/invoices/InvoiceEditor";
import { Notice } from "@/components/ui/Section";
import type { InvoiceDraft } from "@/lib/ai/invoice-draft";
import { toCalendarDate } from "@/lib/dates";
import { useTranslation } from "@/lib/i18n";
import type { TaxRef } from "@/lib/invoices/calculate";

export type DraftDefaults = { taxRates: Array<TaxRef & { isDefault: boolean }>; taxInclusive: boolean };

/** An AI proposal in the normal invoice form: nothing is saved until the person does. */
export function DraftReview({ draft, defaults }: { draft: InvoiceDraft; defaults: DraftDefaults }) {
  const { t, format } = useTranslation();
  return (
    <div className="flex flex-col gap-5">
      <Notice tone="info">{t("ai.reviewNotice")}</Notice>
      <InvoiceEditor
        workspaceTaxes={defaults.taxRates}
        initial={{
          ...draft,
          taxes: defaults.taxRates.filter((rate) => rate.isDefault),
          taxInclusive: defaults.taxInclusive,
          issuedOn: toCalendarDate(new Date(), format.timeZone),
          dueOn: draft.dueAt ? toCalendarDate(new Date(draft.dueAt), format.timeZone) : "",
        }}
      />
    </div>
  );
}
