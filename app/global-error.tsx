"use client";

import { type CSSProperties, useEffect, useSyncExternalStore } from "react";

import { Ground } from "@/components/layout/Ground";
import { Button } from "@/components/ui/Button";
import { createTranslator, DEFAULT_LOCALE, isValidLocale, LOCALE_COOKIE } from "@/lib/i18n/core";
import { loadSentry } from "@/lib/monitoring/sentry-browser";
import { parseTheme, THEME_COOKIE, themeVariables } from "@/lib/theme/colors";

import "./globals.css";
import "./living-surface.css";
import "./living-surface.theme.css";

type GlobalErrorProps = {
  error: Error & { digest?: string };
  reset: () => void;
};

const readCookie = (name: string) =>
  document.cookie
    .split("; ")
    .find((entry) => entry.startsWith(`${name}=`))
    ?.slice(name.length + 1);

const neverChanges = () => () => undefined;

/** Replaces the root layout when it fails, so no provider is available here. */
export default function GlobalError({ error, reset }: GlobalErrorProps) {
  const stored = useSyncExternalStore(neverChanges, () => readCookie(LOCALE_COOKIE), () => undefined);
  const theme = parseTheme(useSyncExternalStore(neverChanges, () => readCookie(THEME_COOKIE), () => undefined));
  const locale = isValidLocale(stored) ? stored : DEFAULT_LOCALE;
  const t = createTranslator(locale);

  useEffect(() => {
    void loadSentry()
      ?.then(({ captureException }) => captureException(error))
      .catch(() => undefined);
  }, [error]);

  return (
    <html lang={locale} data-theme={theme.mode} style={themeVariables(theme) as CSSProperties}>
      <body className="grid min-h-dvh place-items-center p-4">
        <Ground />
        <main className="ls-card flex max-w-lg flex-col gap-4 p-6 text-text sm:p-10">
          <h1 className="type-title">{t("crash.title")}</h1>
          <p className="text-muted">{t("crash.body")}</p>
          {error.digest ? <p className="text-sm text-muted">{t("crash.reference", { digest: error.digest })}</p> : null}
          <div className="mt-2 flex flex-wrap gap-3">
            <Button onClick={reset}>{t("common.retry")}</Button>
            <Button variant="secondary" onClick={() => window.location.assign(window.location.origin)}>
              {t("crash.home")}
            </Button>
          </div>
        </main>
      </body>
    </html>
  );
}
