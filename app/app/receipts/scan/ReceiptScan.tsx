"use client";

import { FileText, Wallet } from "lucide-react";
import { useState } from "react";

import { ExpenseForm, type CategoryOption } from "@/components/expenses/ExpenseForm";
import { DraftReview, type DraftDefaults } from "@/components/invoices/DraftReview";
import { ReceiptUpload } from "@/components/receipts/ReceiptUpload";
import { Notice } from "@/components/ui/Card";
import type { ReceiptDraft } from "@/lib/ai/invoice-draft";
import { cn } from "@/lib/cn";
import { useTranslation } from "@/lib/i18n";

const TARGETS = [
  { value: "expense", icon: Wallet },
  { value: "invoice", icon: FileText },
] as const;

type Target = (typeof TARGETS)[number]["value"];

export function ReceiptScan({ defaults, categories }: { defaults: DraftDefaults; categories: CategoryOption[] }) {
  const { t } = useTranslation();
  const [target, setTarget] = useState<Target>("expense");
  const [result, setResult] = useState<{ id: number; draft: ReceiptDraft } | null>(null);

  return (
    <div className="flex flex-col gap-5">
      <fieldset>
        <legend className="mb-2 text-sm font-medium">{t("receipts.scan.saveAs")}</legend>
        <div className="grid gap-3 sm:grid-cols-2">
          {TARGETS.map(({ value, icon: Icon }) => (
            <label
              key={value}
              className={cn(
                "flex cursor-pointer items-start gap-3 rounded-xl border bg-surface px-4 py-3 has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-primary-ink",
                target === value ? "border-primary-ink" : "border-line hover:border-muted/60",
              )}
            >
              <input
                type="radio"
                name="target"
                value={value}
                checked={target === value}
                onChange={() => setTarget(value)}
                className="mt-1 size-4 shrink-0 accent-[rgb(var(--color-primary-fill))]"
              />
              <span className="min-w-0">
                <span className="flex items-center gap-2 font-medium">
                  <Icon className="size-4 text-muted" aria-hidden />
                  {t(`receipts.scan.targets.${value}`)}
                </span>
                <span className="text-sm text-muted">{t(`receipts.scan.targets.${value}Description`)}</span>
              </span>
            </label>
          ))}
        </div>
      </fieldset>
      <ReceiptUpload onScanned={(draft) => setResult({ id: Date.now(), draft })} />
      {!result ? null : target === "invoice" ? (
        <DraftReview key={result.id} draft={result.draft} defaults={defaults} />
      ) : (
        <>
          <Notice tone="info">{t("receipts.scan.reviewExpense")}</Notice>
          <ExpenseForm
            key={result.id}
            categories={categories}
            initial={{
              spentOn: result.draft.receipt.date ?? "",
              vendor: result.draft.client,
              categoryId: "",
              client: null,
              currency: result.draft.currency,
              amount: result.draft.receipt.total,
              tax: result.draft.receipt.tax,
              note: result.draft.items.map(({ name, qty }) => (qty > 1 ? `${qty} × ${name}` : name)).join(", "),
              source: "scan",
            }}
          />
        </>
      )}
    </div>
  );
}
