"use client";

import { Mark } from "@/components/ui/Mark";
import { cn } from "@/lib/cn";
import { useTranslation } from "@/lib/i18n";
import type { QuoteState } from "@/lib/quotes/service";

const INKS: Record<QuoteState, string> = {
  DRAFT: "text-primary-ink",
  SENT: "text-primary-ink",
  ACCEPTED: "text-success",
  DECLINED: "text-danger",
  EXPIRED: "text-warning",
};

/** The state of a quote: its word, and a box that is full once the client accepted. */
export function QuoteStateBadge({ state, forClient = false, className }: { state: QuoteState; /** "Sent" says nothing to the one who got it. */ forClient?: boolean; className?: string }) {
  const { t } = useTranslation();
  return (
    <span className={cn("inline-flex items-center gap-1.5 whitespace-nowrap font-semibold", INKS[state], className)}>
      <Mark kind={state === "DRAFT" ? "draft" : state === "DECLINED" ? "void" : "open"} share={state === "ACCEPTED" ? 1 : 0} />
      {forClient && state === "SENT" ? t("share.toAnswer") : t(`quotes.states.${state}`)}
    </span>
  );
}
