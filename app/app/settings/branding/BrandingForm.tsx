"use client";

import Image from "next/image";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";

import { Button } from "@/components/ui/Button";
import { Card, CardBody, CardHeader, Notice } from "@/components/ui/Card";
import { ColorField } from "@/components/ui/ColorField";
import { SelectField, TextField } from "@/components/ui/Field";
import { useTheme } from "@/context/ThemeContext";
import { useToast } from "@/context/ToastContext";
import { apiRequest, describeError } from "@/lib/api/client";
import { useTranslation } from "@/lib/i18n";
import { DEFAULT_THEME, isHexColor, normalizeHex } from "@/lib/theme/colors";
import type { WorkspaceSettings } from "@/lib/workspace-settings";

/** Look-alikes of the three standard PDF fonts. */
const FONTS = {
  sans: "Helvetica, Arial, sans-serif",
  serif: '"Times New Roman", Times, serif',
  mono: '"Courier New", Courier, monospace',
};

type Font = keyof typeof FONTS;
type Branding = { logoUrl: string; primaryColor: string; fontFamily: Font };

const isLogoUrl = (value: string) => value === "" || (value.startsWith("https://") && URL.canParse(value));

export function BrandingForm({ settings }: { settings: WorkspaceSettings }) {
  const { t } = useTranslation();
  const { notify } = useToast();
  const { primary } = useTheme();
  const router = useRouter();
  const [form, setForm] = useState<Branding>({
    logoUrl: settings.logoUrl ?? "",
    primaryColor: normalizeHex(settings.primaryColor, DEFAULT_THEME.primary),
    fontFamily: settings.fontFamily === "serif" || settings.fontFamily === "mono" ? settings.fontFamily : "sans",
  });
  const [saving, setSaving] = useState(false);
  const [checked, setChecked] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const change = (changes: Partial<Branding>) => setForm({ ...form, ...changes });
  const logoUrl = form.logoUrl.trim();
  const valid = isLogoUrl(logoUrl) && isHexColor(form.primaryColor);

  const save = async (event: FormEvent) => {
    event.preventDefault();
    setChecked(true);
    if (!valid) return;
    setSaving(true);
    setError(null);
    try {
      await apiRequest(`/api/workspaces/${settings.id}`, { method: "PATCH", body: { ...form, logoUrl: logoUrl || null } });
      notify({ title: t("branding.saved"), variant: "success" });
      router.refresh();
    } catch (failure) {
      setError(describeError(failure, t));
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="grid items-start gap-5 lg:grid-cols-2">
      <Card>
        <CardBody>
          <form onSubmit={save} noValidate className="flex flex-col gap-5">
            <TextField
              label={t("branding.logo")}
              hint={t("branding.logoHint")}
              error={checked && !isLogoUrl(logoUrl) ? t("branding.logoInvalid") : null}
              type="url"
              maxLength={2000}
              placeholder="https://"
              value={form.logoUrl}
              onChange={(event) => change({ logoUrl: event.target.value })}
            />
            <div className="flex flex-col items-start gap-3">
              <ColorField
                label={t("branding.color")}
                codeLabel={t("theme.colorCode")}
                hint={t("theme.colorHint")}
                error={checked && !isHexColor(form.primaryColor) ? t("theme.colorInvalid") : null}
                value={form.primaryColor}
                onChange={(primaryColor) => change({ primaryColor })}
              />
              {form.primaryColor.toLowerCase() === primary ? null : (
                <Button variant="secondary" size="sm" onClick={() => change({ primaryColor: primary })}>
                  {t("branding.useThemeColor")}
                </Button>
              )}
            </div>
            <SelectField label={t("branding.font")} value={form.fontFamily} onChange={(event) => change({ fontFamily: event.target.value as Font })}>
              {(Object.keys(FONTS) as Font[]).map((font) => (
                <option key={font} value={font}>
                  {t(`branding.fonts.${font}`)}
                </option>
              ))}
            </SelectField>
            {error ? <Notice tone="danger">{error}</Notice> : null}
            <Button type="submit" loading={saving} className="self-start">
              {t("branding.save")}
            </Button>
          </form>
        </CardBody>
      </Card>
      <Card>
        <CardHeader title={t("branding.preview")} description={t("branding.previewHint")} />
        <CardBody>
          {/* Paper is white in both modes. */}
          <div data-theme="light" style={{ fontFamily: FONTS[form.fontFamily] }} className="overflow-hidden rounded-lg border border-line bg-surface text-text">
            <div className="h-2" style={{ backgroundColor: normalizeHex(form.primaryColor, DEFAULT_THEME.primary) }} />
            <div className="flex flex-col gap-6 p-5">
              <div className="flex items-start justify-between gap-4">
                <div className="min-w-0 text-xs text-muted">
                  <p className="text-base font-bold text-text">{settings.name}</p>
                  <p className="whitespace-pre-line">{[settings.address, settings.email, settings.phone].filter(Boolean).join("\n")}</p>
                </div>
                {logoUrl && isLogoUrl(logoUrl) ? (
                  <Image key={logoUrl} src={logoUrl} alt={t("branding.logo")} width={130} height={60} unoptimized className="h-15 w-32 object-contain object-right" />
                ) : null}
              </div>
              <p className="text-xl font-bold uppercase" style={{ color: normalizeHex(form.primaryColor, DEFAULT_THEME.primary) }}>
                {t("pdf.invoice")}
              </p>
            </div>
          </div>
        </CardBody>
      </Card>
    </div>
  );
}
