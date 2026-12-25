"use client";

import { Moon, Sparkles, Sun } from "lucide-react";
import { useState, type FormEvent } from "react";

import { Button } from "@/components/ui/Button";
import { Card, CardBody, Notice } from "@/components/ui/Card";
import { ColorField } from "@/components/ui/ColorField";
import { RadioCards } from "@/components/ui/RadioCards";
import { Skeleton } from "@/components/ui/Skeleton";
import { useTheme } from "@/context/ThemeContext";
import { useToast } from "@/context/ToastContext";
import { apiRequest, describeError } from "@/lib/api/client";
import { useTranslation } from "@/lib/i18n";
import { DEFAULT_THEME, isHexColor } from "@/lib/theme/colors";
import type { ColorSuggestion } from "@/lib/theme/suggest";

const MODES = [
  { value: "dark", icon: Moon },
  { value: "light", icon: Sun },
] as const;

const PRESETS = [
  { name: "indigo", primary: DEFAULT_THEME.primary },
  { name: "ocean", primary: "#0ea5e9" },
  { name: "emerald", primary: "#10b981" },
  { name: "violet", primary: "#8b5cf6" },
  { name: "amber", primary: "#f59e0b" },
  { name: "rose", primary: "#e11d48" },
] as const;

export function ThemeSettingsPanel({ aiAvailable }: { aiAvailable: boolean }) {
  const { t } = useTranslation();
  const { notify } = useToast();
  const { primary, mode, updateTheme, saveTheme, isLoading } = useTheme();
  // What is in the text box; the page follows as soon as it is a color.
  const [typed, setTyped] = useState<string | null>(null);
  const [suggestion, setSuggestion] = useState<ColorSuggestion | null>(null);
  const [busy, setBusy] = useState<"save" | "suggest" | null>(null);
  const [error, setError] = useState<string | null>(null);

  const showColor = (color: string) => {
    setTyped(isHexColor(color) ? null : color);
    if (isHexColor(color)) updateTheme({ primary: color });
  };
  const run = async (action: "save" | "suggest", work: () => Promise<void>) => {
    setBusy(action);
    setError(null);
    try {
      await work();
    } catch (failure) {
      setError(describeError(failure, t));
    } finally {
      setBusy(null);
    }
  };
  const suggest = () =>
    run("suggest", async () => {
      const color = await apiRequest<ColorSuggestion>("/api/ai/theme-suggest", { method: "POST", body: { mode } });
      setSuggestion(color);
      showColor(color.primary);
    });
  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (typed !== null) return;
    void run("save", async () => {
      await saveTheme();
      notify({ title: t("theme.saved"), variant: "success" });
    });
  };

  if (isLoading) return <Skeleton className="h-96 max-w-3xl" />;

  return (
    <Card className="max-w-3xl">
      <CardBody>
        <form onSubmit={submit} className="flex flex-col gap-6">
          <RadioCards
            legend={t("theme.mode")}
            name="mode"
            value={mode}
            onChange={(next) => updateTheme({ mode: next })}
            options={MODES.map(({ value, icon: Icon }) => ({
              value,
              label: (
                <>
                  <Icon className="size-4 text-muted" aria-hidden />
                  {t(`theme.modes.${value}`)}
                </>
              ),
            }))}
          />
          <div role="group" aria-labelledby="theme-presets">
            <p id="theme-presets" className="mb-2 text-sm font-medium">
              {t("theme.presets")}
            </p>
            <div className="flex flex-wrap gap-2">
              {PRESETS.map((preset) => (
                <Button
                  key={preset.name}
                  variant="secondary"
                  aria-pressed={primary === preset.primary}
                  onClick={() => showColor(preset.primary)}
                  className="aria-pressed:border-primary-ink"
                  icon={<span aria-hidden className="size-4 rounded-full" style={{ backgroundColor: preset.primary }} />}
                >
                  {t(`theme.colors.${preset.name}`)}
                </Button>
              ))}
            </div>
          </div>
          <ColorField
            label={t("theme.color")}
            codeLabel={t("theme.colorCode")}
            hint={t("theme.colorHint")}
            error={typed === null ? null : t("theme.colorInvalid")}
            value={typed ?? primary}
            onChange={showColor}
          />
          {aiAvailable ? (
            <div className="flex flex-col items-start gap-3">
              <Button variant="secondary" icon={<Sparkles className="size-4" aria-hidden />} loading={busy === "suggest"} onClick={() => void suggest()}>
                {t("theme.suggest")}
              </Button>
              {suggestion ? <Notice title={suggestion.label}>{suggestion.description}</Notice> : null}
            </div>
          ) : null}
          {error ? <Notice tone="danger">{error}</Notice> : null}
          <div className="flex flex-wrap items-center gap-3 border-t border-line pt-4">
            <Button type="submit" loading={busy === "save"}>
              {t("theme.save")}
            </Button>
            <p className="text-sm text-muted">{t("theme.saveHint")}</p>
          </div>
        </form>
      </CardBody>
    </Card>
  );
}
