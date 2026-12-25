"use client";

import { Trash2 } from "lucide-react";
import { useState, type ReactNode } from "react";

import { ClientCombobox } from "@/components/clients/ClientCombobox";
import { Button } from "@/components/ui/Button";
import { CheckboxField, SelectField, TextAreaField, TextField } from "@/components/ui/Field";
import { Section, SectionHeader } from "@/components/ui/Section";
import { cn } from "@/lib/cn";
import { emptyLine, previewAmounts, type DocumentDraft, type DraftErrors, type LineDraft, type TaxOption } from "@/lib/documents/draft";
import { useTranslation } from "@/lib/i18n";
import { formatRate } from "@/lib/invoices/calculate";
import { formatMoney, SUPPORTED_CURRENCIES } from "@/lib/money";

import { TotalsList } from "./TotalsList";

type DocumentEditorProps = {
  draft: DocumentDraft;
  errors: DraftErrors;
  taxes: TaxOption[];
  onChange: (draft: DocumentDraft) => void;
  /** Fields next to the client that differ per document: dates, names. */
  children?: ReactNode;
};

const COLUMNS = "xl:grid-cols-[minmax(0,1fr)_4.5rem_8.5rem_5.5rem_10rem_9rem_2.75rem]";

/** Edits client, lines, taxes, discount and notes of any priced document. */
export function DocumentEditor({ draft, errors, taxes, onChange, children }: DocumentEditorProps) {
  const { t } = useTranslation();
  const amounts = previewAmounts(draft, taxes);
  const currencies: string[] = SUPPORTED_CURRENCIES.map(({ code }) => code);

  const update = (changes: Partial<DocumentDraft>) => onChange({ ...draft, ...changes });
  const updateLine = (key: string, changes: Partial<LineDraft>) =>
    update({ lines: draft.lines.map((line) => (line.key === key ? { ...line, ...changes } : line)) });
  const message = (key: Parameters<typeof t>[0] | undefined) => (key ? t(key) : null);
  /** What was there when the form opened. A line that is added comes in, so it is clear where it went. */
  const [written] = useState(() => new Set(draft.lines.map(({ key }) => key)));
  const customSets = [...new Set(draft.lines.map((line) => line.taxes).filter((value) => value.includes("|")))];

  return (
    <div className="flex flex-col gap-10">
      <div className="grid items-start gap-3 sm:grid-cols-2 xl:grid-cols-[minmax(0,2fr)_repeat(3,minmax(0,1fr))]">
          <div>
            <ClientCombobox
              value={draft.client}
              clientId={draft.clientId}
              error={message(errors.client)}
              onChange={(client, option) =>
                update({
                  client,
                  clientId: option?.id ?? null,
                  // The client's currency applies until something is priced.
                  ...(option && draft.lines.every((line) => !line.price.trim()) ? { currency: option.currency } : {}),
                })
              }
            />
          </div>
          <SelectField label={t("documents.currency")} value={draft.currency} onChange={(event) => update({ currency: event.target.value })}>
            {(currencies.includes(draft.currency) ? currencies : [draft.currency, ...currencies]).map((code) => (
              <option key={code}>{code}</option>
            ))}
          </SelectField>
          {children}
      </div>

      <Section>
        <SectionHeader
          title={t("documents.items")}
          actions={
            <Button variant="secondary" size="sm" onClick={() => update({ lines: [...draft.lines, emptyLine()] })}>
              {t("documents.addItem")}
            </Button>
          }
        />
        {/* The header of the form. On phones every cell has its own label instead. */}
        <div aria-hidden className={cn(COLUMNS, "type-label hidden border-b border-edge pb-1.5 xl:grid [&>span]:px-3")}>
          <span className="pl-0!">{t("documents.itemName")}</span>
          <span>{t("documents.quantity")}</span>
          <span>{t("documents.price")}</span>
          <span>{t("documents.discount")}</span>
          <span>{t("documents.tax")}</span>
          <span className="text-right">{t("documents.amount")}</span>
        </div>
        <ol className="max-xl:divide-y max-xl:divide-line xl:pt-px">
          {draft.lines.map((line, index) => {
            const lineErrors = errors.lines[line.key] ?? {};
            const label = t("documents.itemNumber", { number: index + 1 });
            return (
              <li key={line.key} aria-label={label} className={cn(COLUMNS, !written.has(line.key) && "came-in", "grid grid-cols-2 gap-2 py-4 xl:items-start xl:gap-0 xl:py-0 xl:pl-px")}>
                <TextField
                  inRow
                  className="col-span-2 xl:col-span-1"
                  label={t("documents.itemName")}
                  maxLength={200}
                  value={line.name}
                  error={message(lineErrors.name)}
                  onChange={(event) => updateLine(line.key, { name: event.target.value })}
                />
                <TextField
                  inRow
                  label={t("documents.quantity")}
                  inputMode="numeric"
                  value={line.qty}
                  error={message(lineErrors.qty)}
                  controlClassName="tabular-nums"
                  onChange={(event) => updateLine(line.key, { qty: event.target.value })}
                />
                <TextField
                  inRow
                  label={t("documents.price")}
                  inputMode="decimal"
                  value={line.price}
                  error={message(lineErrors.price)}
                  controlClassName="tabular-nums"
                  onChange={(event) => updateLine(line.key, { price: event.target.value })}
                />
                <TextField
                  inRow
                  label={t("documents.discount")}
                  placeholder="10%"
                  value={line.discount}
                  error={message(lineErrors.discount)}
                  onChange={(event) => updateLine(line.key, { discount: event.target.value })}
                />
                <SelectField inRow label={t("documents.tax")} value={line.taxes} onChange={(event) => updateLine(line.key, { taxes: event.target.value })}>
                  <option value="document">{t("documents.taxOfDocument")}</option>
                  <option value="none">{t("documents.noTax")}</option>
                  {taxes.map((tax) => (
                    <option key={tax.key} value={tax.key}>
                      {tax.name} {formatRate(tax.rateBps)}
                    </option>
                  ))}
                  {customSets.map((set) => (
                    <option key={set} value={set}>
                      {taxes.filter((tax) => set.split("|").includes(tax.key)).map((tax) => tax.name).join(" + ")}
                    </option>
                  ))}
                </SelectField>
                <div className="flex flex-col justify-center xl:-ml-px xl:-mt-px xl:min-h-[42px] xl:border xl:border-edge xl:px-3">
                  <span className="type-label xl:sr-only">{t("documents.amount")}</span>
                  <output className="whitespace-nowrap font-semibold tabular-nums xl:text-right">
                    {formatMoney(amounts?.lines[index] ?? 0, draft.currency)}
                  </output>
                </div>
                <Button
                  variant="ghost"
                  className="justify-self-end px-3! xl:justify-self-start"
                  aria-label={t("documents.removeItem", { number: index + 1 })}
                  disabled={draft.lines.length === 1}
                  onClick={() => update({ lines: draft.lines.filter(({ key }) => key !== line.key) })}
                >
                  <Trash2 className="size-4" aria-hidden />
                </Button>
              </li>
            );
          })}
        </ol>
      </Section>

      <div className="grid items-start gap-x-12 gap-y-6 lg:grid-cols-[minmax(0,1fr)_24rem]">
            <TextAreaField
              label={t("documents.notes")}
              optionalLabel={t("common.optional")}
              maxLength={2000}
              value={draft.notes}
              onChange={(event) => update({ notes: event.target.value })}
            />
          <div className="flex flex-col gap-4">
            <TextField
              label={t("documents.documentDiscount")}
              optionalLabel={t("common.optional")}
              hint={t("documents.discountHint")}
              value={draft.discount}
              error={message(errors.discount)}
              onChange={(event) => update({ discount: event.target.value })}
            />
            <fieldset className="flex flex-col gap-2">
              <legend className="type-label mb-1.5">{t("documents.taxes")}</legend>
              {taxes.length === 0 ? <p className="text-sm text-muted">{t("documents.noTaxesConfigured")}</p> : null}
              {taxes.map((tax) => (
                <CheckboxField
                  key={tax.key}
                  label={`${tax.name} ${formatRate(tax.rateBps)}`}
                  checked={draft.taxes.includes(tax.key)}
                  onChange={(event) =>
                    update({ taxes: event.target.checked ? [...draft.taxes, tax.key] : draft.taxes.filter((key) => key !== tax.key) })
                  }
                />
              ))}
              <CheckboxField
                label={t("tax.inclusive")}
                checked={draft.taxInclusive}
                onChange={(event) => update({ taxInclusive: event.target.checked })}
              />
            </fieldset>
            {amounts ? (
              <TotalsList
                className="border-t-2 border-primary-ink pt-3"
                document={{ ...amounts, currency: draft.currency, taxInclusive: draft.taxInclusive }}
              />
            ) : (
              <p className="text-sm text-danger">{t("documents.errors.tooLarge")}</p>
            )}
          </div>
      </div>
    </div>
  );
}
