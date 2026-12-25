"use client";

import { Badge, type Tone } from "@/components/ui/Card";
import { useTranslation } from "@/lib/i18n";
import type { QuoteState } from "@/lib/quotes/service";

const TONES: Record<QuoteState, Tone> = { DRAFT: "neutral", SENT: "info", ACCEPTED: "success", DECLINED: "danger", EXPIRED: "warning" };

export function QuoteStateBadge({ state }: { state: QuoteState }) {
  const { t } = useTranslation();
  return <Badge tone={TONES[state]}>{t(`quotes.states.${state}`)}</Badge>;
}
