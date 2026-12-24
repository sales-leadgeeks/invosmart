"use client";

import { Plus, Trash2 } from "lucide-react";
import type { ReactNode } from "react";

import { ClientCombobox } from "@/components/clients/ClientCombobox";
import { Button } from "@/components/ui/Button";
import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import { CheckboxField, SelectField, TextAreaField, TextField } from "@/components/ui/Field";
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

/** Edits client, lines, taxes, discount and notes of any priced document. */
export function DocumentEditor({ draft, errors, taxes, onChange, children }: DocumentEditorProps) {
  const { t } = useTranslation();
  const amounts = previewAmounts(draft, taxes);
  const currencies: string[] = SUPPORTED_CURRENCIES.map(({ code }) => code);

  const update = (changes: Partial<DocumentDraft>) => onChange({ ...draft, ...changes });
  const updateLine = (key: string, changes: Partial<LineDraft>) =>
    update({ lines: draft.lines.map((line) => (line.key === key ? { ...line, ...changes } : line)) });
  const message = (key: Parameters<typeof t>[0] | undefined) => (key ? t(key) : null);
  const customSets = [...new Set(draft.lines.map((line) => line.taxes).filter((value) => value.includes("|")))];

  return (
    <div className="flex flex-col gap-5">
      <Card>
        <CardBody className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <div className="sm:col-span-2">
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
        </CardBody>
      </Card>

      <Card>
        <CardHeader
          title={t("documents.items")}
          actions={
            <Button variant="secondary" size="sm" icon={<Plus className="size-4" aria-hidden />} onClick={() => update({ lines: [...draft.lines, emptyLine()] })}>
              {t("documents.addItem")}
            </Button>
          }
        />
        <ol className="divide-y divide-line">
          {draft.lines.map((line, index) => {
            const lineErrors = errors.lines[line.key] ?? {};
            const label = t("documents.itemNumber", { number: index + 1 });
            return (
              <li key={line.key} aria-label={label} className="grid grid-cols-2 gap-3 px-4 py-4 sm:px-5 lg:grid-cols-[minmax(0,1fr)_4.5rem_8rem_5.5rem_12rem_8rem_2.5rem] lg:items-start">
                <TextField
                  className="col-span-2 lg:col-span-1"
                  label={t("documents.itemName")}
                  maxLength={200}
                  value={line.name}
                  error={message(lineErrors.name)}
                  onChange={(event) => updateLine(line.key, { name: event.target.value })}
                />
                <TextField
                  label={t("documents.quantity")}
                  inputMode="numeric"
                  value={line.qty}
                  error={message(lineErrors.qty)}
                  controlClassName="tabular-nums"
                  onChange={(event) => updateLine(line.key, { qty: event.target.value })}
                />
                <TextField
                  label={t("documents.price")}
                  inputMode="decimal"
                  value={line.price}
                  error={message(lineErrors.price)}
                  controlClassName="tabular-nums"
                  onChange={(event) => updateLine(line.key, { price: event.target.value })}
                />
                <TextField
                  label={t("documents.discount")}
                  placeholder="10%"
                  value={line.discount}
                  error={message(lineErrors.discount)}
                  onChange={(event) => updateLine(line.key, { discount: event.target.value })}
                />
                <SelectField label={t("documents.tax")} value={line.taxes} onChange={(event) => updateLine(line.key, { taxes: event.target.value })}>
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
                <div className="flex flex-col gap-1.5">
                  <span className="text-sm font-medium">{t("documents.amount")}</span>
                  <output className="flex min-h-10 items-center text-sm font-medium tabular-nums">
                    {formatMoney(amounts?.lines[index] ?? 0, draft.currency)}
                  </output>
                </div>
                <Button
                  variant="ghost"
                  className="self-end px-0 lg:mt-6.5 lg:self-start"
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
      </Card>

      <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_24rem]">
        <Card>
          <CardBody>
            <TextAreaField
              label={t("documents.notes")}
              optionalLabel={t("common.optional")}
              maxLength={2000}
              value={draft.notes}
              onChange={(event) => update({ notes: event.target.value })}
            />
          </CardBody>
        </Card>
        <Card>
          <CardBody className="flex flex-col gap-4">
            <TextField
              label={t("documents.documentDiscount")}
              optionalLabel={t("common.optional")}
              hint={t("documents.discountHint")}
              value={draft.discount}
              error={message(errors.discount)}
              onChange={(event) => update({ discount: event.target.value })}
            />
            <fieldset className="flex flex-col gap-2">
              <legend className="mb-2 text-sm font-medium">{t("documents.taxes")}</legend>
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
                className="border-t border-line pt-3"
                document={{ ...amounts, currency: draft.currency, taxInclusive: draft.taxInclusive }}
              />
            ) : (
              <p className="text-sm text-danger">{t("documents.errors.tooLarge")}</p>
            )}
          </CardBody>
        </Card>
      </div>
    </div>
  );
}
