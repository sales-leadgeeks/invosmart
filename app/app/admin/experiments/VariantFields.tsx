"use client";

import type { ExperimentAxis } from "@prisma/client";

import { SelectField, TextAreaField } from "@/components/ui/Field";
import { WEEKDAYS } from "@/lib/ai/weekdays";
import { useTranslation } from "@/lib/i18n";

export type VariantDraft = { text: string; day: (typeof WEEKDAYS)[number]; hour: number };

export const EMPTY_VARIANT: VariantDraft = { text: "", day: "monday", hour: 9 };

const TEXT_FIELDS = { HOOK: "hook", CAPTION: "caption", CTA: "cta" } as const;

/** The body the API expects for this kind of experiment. */
export const toContent = (axis: ExperimentAxis, { text, day, hour }: VariantDraft) =>
  axis === "SCHEDULE" ? { schedule: { day, hour } } : { [TEXT_FIELDS[axis]]: text };

type VariantFieldsProps = { axis: ExperimentAxis; value: VariantDraft; onChange: (value: VariantDraft) => void };

export function VariantFields({ axis, value, onChange }: VariantFieldsProps) {
  const { t } = useTranslation();
  if (axis !== "SCHEDULE") {
    return (
      <TextAreaField label={t("operator.experiments.text")} required maxLength={1_000} value={value.text} onChange={(event) => onChange({ ...value, text: event.target.value })} />
    );
  }
  return (
    <div className="grid grid-cols-2 gap-4">
      <SelectField label={t("operator.experiments.day")} value={value.day} onChange={(event) => onChange({ ...value, day: event.target.value as VariantDraft["day"] })}>
        {WEEKDAYS.map((day) => (
          <option key={day} value={day}>
            {t(`operator.experiments.days.${day}`)}
          </option>
        ))}
      </SelectField>
      <SelectField label={t("operator.experiments.hour")} value={value.hour} onChange={(event) => onChange({ ...value, hour: Number(event.target.value) })}>
        {Array.from({ length: 24 }, (_, hour) => (
          <option key={hour} value={hour}>
            {String(hour).padStart(2, "0")}
          </option>
        ))}
      </SelectField>
    </div>
  );
}
