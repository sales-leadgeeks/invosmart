"use client";

import type { RecurringStatus } from "@prisma/client";

import { Badge, type Tone } from "@/components/ui/Section";
import { useTranslation } from "@/lib/i18n";

const TONES: Record<RecurringStatus, Tone> = { ACTIVE: "success", PAUSED: "warning", ENDED: "neutral" };

export function RecurringStatusBadge({ status, failed = false }: { status: RecurringStatus; failed?: boolean }) {
  const { t } = useTranslation();
  return failed ? <Badge tone="danger">{t("recurring.failed")}</Badge> : <Badge tone={TONES[status]}>{t(`recurring.statuses.${status}`)}</Badge>;
}
