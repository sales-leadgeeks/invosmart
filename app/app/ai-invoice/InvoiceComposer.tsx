"use client";

import { Sparkles } from "lucide-react";
import { useState, type FormEvent } from "react";

import { DraftReview, type DraftDefaults } from "@/components/invoices/DraftReview";
import { Button } from "@/components/ui/Button";
import { Card, CardBody, Notice } from "@/components/ui/Card";
import { TextAreaField } from "@/components/ui/Field";
import type { InvoiceDraft } from "@/lib/ai/invoice-draft";
import { apiRequest, describeError } from "@/lib/api/client";
import { useTranslation } from "@/lib/i18n";

export function InvoiceComposer({ defaults }: { defaults: DraftDefaults }) {
  const { t } = useTranslation();
  const [prompt, setPrompt] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<{ id: number; draft: InvoiceDraft } | null>(null);

  const generate = async (event: FormEvent) => {
    event.preventDefault();
    if (!prompt.trim()) {
      setError(t("ai.promptRequired"));
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const draft = await apiRequest<InvoiceDraft>("/api/invoices/ai", { method: "POST", body: { prompt: prompt.trim() } });
      setResult({ id: Date.now(), draft });
    } catch (failure) {
      setError(describeError(failure, t));
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="flex flex-col gap-5">
      <Card>
        <CardBody>
          <form onSubmit={generate} noValidate className="flex flex-col gap-4">
            <TextAreaField
              label={t("ai.prompt")}
              hint={t("ai.promptHint")}
              placeholder={t("ai.promptExample")}
              maxLength={4000}
              value={prompt}
              onChange={(event) => setPrompt(event.target.value)}
            />
            {error ? <Notice tone="danger">{error}</Notice> : null}
            <Button type="submit" loading={loading} icon={<Sparkles className="size-4" aria-hidden />} className="self-start">
              {t("ai.generate")}
            </Button>
          </form>
        </CardBody>
      </Card>
      {result ? <DraftReview key={result.id} draft={result.draft} defaults={defaults} /> : null}
    </div>
  );
}
