"use client";

import { useState } from "react";

import { DraftReview, type DraftDefaults } from "@/components/invoices/DraftReview";
import { ReceiptUpload } from "@/components/receipts/ReceiptUpload";
import type { InvoiceDraft } from "@/lib/ai/invoice-draft";

export function ReceiptScan({ defaults }: { defaults: DraftDefaults }) {
  const [result, setResult] = useState<{ id: number; draft: InvoiceDraft } | null>(null);
  return (
    <div className="flex flex-col gap-5">
      <ReceiptUpload onScanned={(draft) => setResult({ id: Date.now(), draft })} />
      {result ? <DraftReview key={result.id} draft={result.draft} defaults={defaults} /> : null}
    </div>
  );
}
