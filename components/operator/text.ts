import type { Translate } from "@/lib/i18n/core";
import type { Formatter } from "@/lib/i18n/format";

/** 0.12 prints as "12% faster". */
export const impactText = (impact: number, { t, format }: { t: Translate; format: Formatter }): string => {
  if (impact === 0) return t("operator.recommendations.unchanged");
  return t(impact > 0 ? "operator.recommendations.faster" : "operator.recommendations.slower", { value: format.percent(Math.abs(impact)) });
};

/** Never "0%" or "100%": the estimate cannot rule anything out. */
export const probabilityText = (probability: number, { percent }: Formatter): string => {
  if (probability > 0.999) return `> ${percent(0.999)}`;
  return probability < 0.001 ? `< ${percent(0.001)}` : percent(probability);
};
