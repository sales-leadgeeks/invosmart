import { Notice } from "@/components/ui/Section";
import type { Translate } from "@/lib/i18n/core";

export const AgentOffNotice = ({ t, name }: { t: Translate; name: string }) => (
  <Notice title={t("operator.agentOff")} className="mb-4">
    {t("operator.agentOffHint", { name })}
  </Notice>
);

export const NeedsPosthogNotice = ({ t }: { t: Translate }) => (
  <Notice tone="warning" title={t("operator.needsPostHog")} className="mb-4">
    {t("operator.needsPostHogHint")}
  </Notice>
);

export const NeedsAiNotice = ({ t }: { t: Translate }) => (
  <Notice tone="warning" title={t("operator.needsAi")} className="mb-4">
    {t("operator.needsAiHint")}
  </Notice>
);
