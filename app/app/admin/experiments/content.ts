import type { Tone } from "@/components/ui/Section";
import type { Experiment, VariantContent } from "@/lib/ai/experiments";
import { WEEKDAYS } from "@/lib/ai/weekdays";
import type { Translate } from "@/lib/i18n/core";

export const STATUS_TONES: Record<Experiment["status"], Tone> = { running: "info", paused: "warning", stopped: "neutral", completed: "success" };

/** What the variant says. Schedules from before the current version name the day in Indonesian. */
export const contentText = ({ hook, caption, cta, schedule }: VariantContent, t: Translate): string => {
  if (!schedule) return hook ?? caption ?? cta ?? "–";
  const day = WEEKDAYS.find((name) => name === schedule.day);
  return t("operator.experiments.slot", { day: day ? t(`operator.experiments.days.${day}`) : schedule.day, hour: String(schedule.hour).padStart(2, "0") });
};

export const variantName = (key: string, t: Translate): string => {
  const number = /^variant-(\d+)$/.exec(key)?.[1];
  return number ? t("operator.experiments.variantName", { number }) : t("operator.experiments.baseline");
};
