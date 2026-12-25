"use client";

import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";

import { ClientCombobox } from "@/components/clients/ClientCombobox";
import { Button, ButtonLink } from "@/components/ui/Button";
import { CurrencyOptions } from "@/components/ui/CurrencyOptions";
import { SelectField, TextAreaField, TextField } from "@/components/ui/Field";
import { Notice, Section, SectionBody, SectionHeader } from "@/components/ui/Section";
import { useToast } from "@/context/ToastContext";
import { useHydrated } from "@/hooks/useHydrated";
import { useOpenPage } from "@/hooks/useOpenPage";
import { useUnsavedChanges } from "@/hooks/useUnsavedChanges";
import { apiRequest, describeError } from "@/lib/api/client";
import { toCalendarDate } from "@/lib/dates";
import { useTranslation } from "@/lib/i18n";
import { parseMoneyInput, toMoneyInput } from "@/lib/money";

export type CategoryOption = { id: string; name: string };

export type ExpenseFormInitial = {
  id?: string;
  spentOn: string;
  vendor: string;
  categoryId: string;
  client: { id: string; name: string } | null;
  currency: string;
  /** Null leaves the field empty. */
  amount: number | null;
  tax: number;
  note: string | null;
  source: "manual" | "scan";
};

type FieldErrors = Partial<Record<"spentOn" | "vendor" | "categoryId" | "client" | "amount" | "tax", string>>;

export function ExpenseForm({ initial, categories }: { initial: ExpenseFormInitial; categories: CategoryOption[] }) {
  const { t, format } = useTranslation();
  const { notify } = useToast();
  const router = useRouter();
  const openPage = useOpenPage();
  const hydrated = useHydrated();
  const [draft, setDraft] = useState(() => ({
    spentOn: initial.spentOn,
    vendor: initial.vendor,
    categoryId: initial.categoryId,
    client: initial.client?.name ?? "",
    clientId: initial.client?.id ?? null,
    currency: initial.currency,
    amount: initial.amount === null ? "" : toMoneyInput(initial.amount, initial.currency),
    tax: initial.tax > 0 ? toMoneyInput(initial.tax, initial.currency) : "",
    note: initial.note ?? "",
  }));
  const [errors, setErrors] = useState<FieldErrors>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [dirty, setDirty] = useState(false);
  const unsavedDialog = useUnsavedChanges(dirty && !saving);
  const today = toCalendarDate(new Date(), format.timeZone);

  const change = (changes: Partial<typeof draft>) => {
    setDraft((current) => ({ ...current, ...changes }));
    setDirty(true);
  };
  const bind = (field: "spentOn" | "vendor" | "categoryId" | "currency" | "amount" | "tax" | "note") => ({
    name: field,
    value: draft[field],
    error: field in errors ? errors[field as keyof FieldErrors] : undefined,
    onChange: (event: { target: { value: string } }) => change({ [field]: event.target.value }),
  });

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    const amount = parseMoneyInput(draft.amount, draft.currency);
    const tax = draft.tax.trim() ? parseMoneyInput(draft.tax, draft.currency) : 0;
    const invalid: FieldErrors = {
      ...(draft.vendor.trim() ? {} : { vendor: t("expenses.form.vendorRequired") }),
      ...(!draft.spentOn ? { spentOn: t("expenses.form.dateRequired") } : draft.spentOn > today ? { spentOn: t("expenses.form.dateFuture") } : {}),
      ...(draft.categoryId ? {} : { categoryId: t("expenses.form.categoryRequired") }),
      ...(draft.client.trim() && !draft.clientId ? { client: t("expenses.form.clientUnknown") } : {}),
      ...(amount ? {} : { amount: t("expenses.form.amountInvalid") }),
      ...(tax === null ? { tax: t("expenses.form.taxInvalid") } : amount && tax > amount ? { tax: t("expenses.form.taxTooHigh") } : {}),
    };
    setErrors(invalid);
    setFormError(null);
    if (Object.keys(invalid).length > 0) return;

    setSaving(true);
    try {
      await apiRequest(initial.id ? `/api/expenses/${initial.id}` : "/api/expenses", {
        method: initial.id ? "PUT" : "POST",
        body: {
          spentOn: draft.spentOn,
          vendor: draft.vendor,
          categoryId: draft.categoryId,
          clientId: draft.clientId,
          currency: draft.currency,
          amount,
          tax,
          note: draft.note,
          ...(initial.id ? {} : { source: initial.source }),
        },
      });
      setDirty(false);
      notify({ title: t("expenses.saved"), variant: "success" });
      openPage("/app/expenses");
      router.refresh();
    } catch (failure) {
      setFormError(describeError(failure, t));
      setSaving(false);
    }
  };

  const optional = t("common.optional");
  return (
    <form onSubmit={submit} noValidate>
      <fieldset disabled={!hydrated || saving} className="flex min-w-0 flex-col gap-5">
        <Section>
          <SectionHeader title={t("expenses.form.details")} />
          <SectionBody className="grid gap-4 sm:grid-cols-2">
            <TextField label={t("expenses.vendor")} required maxLength={200} autoComplete="off" hint={t("expenses.form.vendorHint")} {...bind("vendor")} />
            <TextField label={t("expenses.date")} type="date" required max={today} {...bind("spentOn")} />
            <SelectField label={t("expenses.category")} required {...bind("categoryId")}>
              <option value="">{t("expenses.form.categoryPlaceholder")}</option>
              {categories.map(({ id, name }) => (
                <option key={id} value={id}>
                  {name}
                </option>
              ))}
            </SelectField>
            <SelectField label={t("expenses.currency")} {...bind("currency")}>
              <CurrencyOptions current={draft.currency} />
            </SelectField>
            <TextField
              label={t("expenses.form.amountLabel", { currency: draft.currency })}
              required
              inputMode="decimal"
              autoComplete="off"
              hint={t("expenses.form.amountHint")}
              {...bind("amount")}
            />
            <TextField
              label={t("expenses.form.taxLabel", { currency: draft.currency })}
              optionalLabel={optional}
              inputMode="decimal"
              autoComplete="off"
              hint={t("expenses.form.taxHint")}
              {...bind("tax")}
            />
            <ClientCombobox
              value={draft.client}
              clientId={draft.clientId}
              error={errors.client}
              hint={t("expenses.form.clientHint")}
              optionalLabel={optional}
              onChange={(name, client) => change({ client: name, clientId: client?.id ?? null })}
            />
            <TextAreaField className="sm:col-span-2" label={t("expenses.note")} optionalLabel={optional} maxLength={1_000} rows={3} {...bind("note")} />
          </SectionBody>
        </Section>
        {formError ? <Notice tone="danger">{formError}</Notice> : null}
        <div className="flex flex-row-reverse flex-wrap justify-end gap-2">
          <ButtonLink href="/app/expenses" variant="ghost">
            {t("common.cancel")}
          </ButtonLink>
          <Button type="submit" loading={saving}>
            {t("expenses.form.save")}
          </Button>
        </div>
      </fieldset>
      {unsavedDialog}
    </form>
  );
}
