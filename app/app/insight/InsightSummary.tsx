"use client";

import { Sparkles } from "lucide-react";
import { useState } from "react";

import { Button } from "@/components/ui/Button";
import { Card, CardBody, CardHeader, Notice } from "@/components/ui/Card";
import type { InsightAnswer } from "@/lib/ai/insight";
import { apiRequest, describeError } from "@/lib/api/client";
import { useTranslation } from "@/lib/i18n";

/** Asks the AI only when the person wants it: every answer is a paid request. */
export function InsightSummary({ currency }: { currency: string }) {
  const { t } = useTranslation();
  const [answer, setAnswer] = useState<InsightAnswer | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const ask = async () => {
    setLoading(true);
    setError(null);
    try {
      setAnswer(await apiRequest<InsightAnswer>("/api/ai/invoice-insight", { method: "POST", body: { currency } }));
    } catch (failure) {
      setError(describeError(failure, t));
    } finally {
      setLoading(false);
    }
  };

  return (
    <Card>
      <CardHeader
        className={error || answer ? undefined : "border-b-0"}
        title={t("insight.summary")}
        description={t("insight.summaryDescription")}
        actions={
          <Button variant={answer ? "secondary" : "primary"} loading={loading} onClick={() => void ask()} icon={<Sparkles className="size-4" aria-hidden />}>
            {t(answer ? "insight.askAgain" : "insight.ask")}
          </Button>
        }
      />
      <div aria-live="polite">
        {error || answer ? (
          <CardBody className="flex flex-col gap-4">
            {error ? <Notice tone="danger">{error}</Notice> : null}
            {answer ? (
              <dl className="flex max-w-3xl flex-col gap-3 text-sm">
                <div>
                  <dt className="font-medium">{t("insight.whatStandsOut")}</dt>
                  <dd className="mt-0.5">{answer.insight}</dd>
                </div>
                <div>
                  <dt className="font-medium">{t("insight.nextStep")}</dt>
                  <dd className="mt-0.5">{answer.recommendation}</dd>
                </div>
              </dl>
            ) : null}
            {answer ? <p className="text-xs text-muted">{t("insight.disclaimer")}</p> : null}
          </CardBody>
        ) : null}
      </div>
    </Card>
  );
}
