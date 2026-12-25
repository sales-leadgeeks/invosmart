"use client";

import { useState } from "react";

import { CheckboxField } from "@/components/ui/Field";
import { Section, SectionBody, SectionHeader } from "@/components/ui/Section";
import { useToast } from "@/context/ToastContext";
import { apiRequest, describeError } from "@/lib/api/client";
import { useTranslation } from "@/lib/i18n";
import { NOTIFICATION_CATEGORIES, type NotificationCategory } from "@/lib/notifications/types";

/** Every change saves at once; there is nothing to confirm. */
export function NotificationPreferences({ initialMuted }: { initialMuted: NotificationCategory[] }) {
  const { t } = useTranslation();
  const { notify } = useToast();
  const [muted, setMuted] = useState(initialMuted);
  const [busy, setBusy] = useState(false);

  const toggle = async (category: NotificationCategory, on: boolean) => {
    const previous = muted;
    const next = on ? muted.filter((entry) => entry !== category) : [...muted, category];
    setMuted(next);
    setBusy(true);
    try {
      await apiRequest("/api/notifications/preferences", { method: "PUT", body: { muted: next } });
      notify({ title: t("notifications.preferencesSaved"), variant: "success" });
    } catch (failure) {
      setMuted(previous);
      notify({ title: describeError(failure, t), variant: "error" });
    } finally {
      setBusy(false);
    }
  };

  return (
    <Section sunk>
      <SectionHeader title={t("notifications.preferences")} />
      <SectionBody>
        <fieldset disabled={busy} className="flex flex-col gap-4">
          <legend className="sr-only">{t("notifications.preferences")}</legend>
          {NOTIFICATION_CATEGORIES.map((category) => (
            <CheckboxField
              key={category}
              label={t(`notifications.categories.${category}`)}
              hint={t(`notifications.categoryHints.${category}`)}
              checked={!muted.includes(category)}
              onChange={(event) => void toggle(category, event.target.checked)}
            />
          ))}
        </fieldset>
      </SectionBody>
    </Section>
  );
}
