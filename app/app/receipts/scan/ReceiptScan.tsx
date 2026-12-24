"use client";

import { FileText, Wallet } from "lucide-react";
import { useState } from "react";

import { ExpenseForm, type CategoryOption } from "@/components/expenses/ExpenseForm";
import { DraftReview, type DraftDefaults } from "@/components/invoices/DraftReview";
import { ReceiptUpload } from "@/components/receipts/ReceiptUpload";
import { Notice } from "@/components/ui/Card";
import { RadioCards } from "@/components/ui/RadioCards";
import type { ReceiptDraft } from "@/lib/ai/invoice-draft";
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
      <RadioCards
        legend={t("receipts.scan.saveAs")}
        name="target"
        value={target}
        onChange={setTarget}
        options={TARGETS.map(({ value, icon: Icon }) => ({
          value,
          label: (
            <>
              <Icon className="size-4 text-muted" aria-hidden />
              {t(`receipts.scan.targets.${value}`)}
            </>
          ),
          description: t(`receipts.scan.targets.${value}Description`),
        }))}
      />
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
