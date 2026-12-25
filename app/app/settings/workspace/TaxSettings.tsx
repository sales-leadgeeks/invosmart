"use client";

import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";

import { Button } from "@/components/ui/Button";
import { ConfirmActionDialog } from "@/components/ui/ConfirmActionDialog";
import { CheckboxField, TextField } from "@/components/ui/Field";
import { Notice, Section, SectionBody, SectionHeader } from "@/components/ui/Section";
import { useToast } from "@/context/ToastContext";
import { apiRequest, describeError } from "@/lib/api/client";
import { useTranslation } from "@/lib/i18n";
import { formatRate } from "@/lib/invoices/calculate";
import type { WorkspaceSettings } from "@/lib/workspace-settings";

type TaxRate = WorkspaceSettings["taxRates"][number];

/** "11", "11.5" or "11,25" to basis points; null when it is not a rate. */
export const parseRate = (text: string): number | null => {
  const match = /^(\d{1,3})(?:[.,](\d{1,2}))?$/.exec(text.trim());
  if (!match) return null;
  const rateBps = Number(match[1]) * 100 + Number((match[2] ?? "").padEnd(2, "0"));
  return rateBps <= 10_000 ? rateBps : null;
};

export function TaxSettings({ settings }: { settings: WorkspaceSettings }) {
  const { t } = useTranslation();
  const { notify } = useToast();
  const router = useRouter();
  const [draft, setDraft] = useState({ name: "", rate: "", isDefault: true });
  const [errors, setErrors] = useState<{ name?: string; rate?: string; form?: string }>({});
  const [busy, setBusy] = useState<string | null>(null);
  const [archiving, setArchiving] = useState<TaxRate | null>(null);
  const base = `/api/workspaces/${settings.id}`;

  const run = async (key: string, action: () => Promise<unknown>): Promise<boolean> => {
    setBusy(key);
    setErrors({});
    try {
      await action();
      notify({ title: t("tax.saved"), variant: "success" });
      router.refresh();
      return true;
    } catch (failure) {
      setErrors({ form: describeError(failure, t) });
      return false;
    } finally {
      setBusy(null);
    }
  };

  const add = async (event: FormEvent) => {
    event.preventDefault();
    const name = draft.name.trim();
    const rateBps = parseRate(draft.rate);
    if (!name || rateBps === null) {
      setErrors({
        ...(name ? {} : { name: t("tax.nameRequired") }),
        ...(rateBps === null ? { rate: t("tax.invalidRate") } : {}),
      });
      return;
    }
    const added = await run("add", () =>
      apiRequest(`${base}/tax-rates`, { method: "POST", body: { name, rateBps, isDefault: draft.isDefault } }),
    );
    if (added) setDraft({ name: "", rate: "", isDefault: true });
  };

  return (
    <Section sunk>
      <SectionHeader title={t("tax.title")} description={t("tax.description")} />
      <SectionBody className="flex flex-col gap-7">
        {settings.taxRates.length > 0 ? (
          <ul className="flex flex-col gap-2">
            {settings.taxRates.map((rate) => (
              <li key={rate.id} className="flex flex-wrap items-center ls-card pill gap-x-4 gap-y-2 py-2.5 pl-5 pr-3 [--r:16px]">
                <span className="min-w-0 flex-1 font-medium">
                  {rate.name} <span className="ml-1 tabular-nums text-muted">{formatRate(rate.rateBps)}</span>
                </span>
                <CheckboxField
                  label={t("tax.defaultBadge")}
                  checked={rate.isDefault}
                  disabled={busy !== null}
                  onChange={(event) => {
                    const isDefault = event.target.checked;
                    void run(rate.id, () => apiRequest(`${base}/tax-rates/${rate.id}`, { method: "PATCH", body: { isDefault } }));
                  }}
                />
                <Button variant="ghost" size="sm" disabled={busy !== null} onClick={() => setArchiving(rate)}>
                  {t("tax.archive")}
                </Button>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-sm text-muted">{t("tax.empty")}</p>
        )}

        <form onSubmit={add} noValidate className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_8rem]">
          <TextField
            label={t("tax.name")}
            placeholder="PPN"
            maxLength={40}
            value={draft.name}
            error={errors.name}
            onChange={(event) => setDraft({ ...draft, name: event.target.value })}
          />
          <TextField
            label={t("tax.rate")}
            placeholder="11"
            inputMode="decimal"
            value={draft.rate}
            error={errors.rate}
            onChange={(event) => setDraft({ ...draft, rate: event.target.value })}
          />
          <CheckboxField
            className="sm:col-span-2"
            label={t("tax.default")}
            checked={draft.isDefault}
            onChange={(event) => setDraft({ ...draft, isDefault: event.target.checked })}
          />
          <Button type="submit" variant="secondary" loading={busy === "add"} className="justify-self-start sm:col-span-2">
            {t("tax.add")}
          </Button>
        </form>

        <CheckboxField
          className="border-t border-line pt-5"
          label={t("tax.inclusive")}
          hint={t("tax.inclusiveHint")}
          checked={settings.taxInclusive}
          disabled={busy !== null}
          onChange={(event) => {
            const taxInclusive = event.target.checked;
            void run("inclusive", () => apiRequest(base, { method: "PATCH", body: { taxInclusive } }));
          }}
        />
        <p className="type-label">{t("tax.ppnHint")}</p>
        {errors.form ? <Notice tone="danger">{errors.form}</Notice> : null}
      </SectionBody>

      <ConfirmActionDialog
        open={archiving !== null}
        title={t("tax.archiveTitle", { name: archiving?.name ?? "" })}
        description={t("tax.archiveDescription")}
        confirmLabel={t("tax.archive")}
        confirmTone="destructive"
        loading={busy !== null}
        onClose={() => setArchiving(null)}
        onConfirm={() => {
          if (!archiving) return;
          const { id } = archiving;
          void run(id, () => apiRequest(`${base}/tax-rates/${id}`, { method: "DELETE" })).then(() => setArchiving(null));
        }}
      />
    </Section>
  );
}
