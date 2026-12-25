"use client";

import { useEffect, useSyncExternalStore } from "react";

import { Button } from "@/components/ui/Button";
import { createTranslator, DEFAULT_LOCALE, isValidLocale, LOCALE_COOKIE } from "@/lib/i18n/core";
import { loadSentry } from "@/lib/monitoring/sentry-browser";
import { DEFAULT_THEME, parseTheme, THEME_COOKIE } from "@/lib/theme/colors";

import "./globals.css";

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
  const mode = useSyncExternalStore(neverChanges, () => parseTheme(readCookie(THEME_COOKIE)).mode, () => DEFAULT_THEME.mode);
  const locale = isValidLocale(stored) ? stored : DEFAULT_LOCALE;
  const t = createTranslator(locale);

  useEffect(() => {
    void loadSentry()
      ?.then(({ captureException }) => captureException(error))
      .catch(() => undefined);
  }, [error]);

  return (
    <html lang={locale} data-theme={mode}>
      <body>
        <main className="mx-auto flex min-h-dvh max-w-md flex-col justify-center gap-4 p-6">
          <h1 className="text-3xl">{t("crash.title")}</h1>
          <p className="text-muted">{t("crash.body")}</p>
          {error.digest ? <p className="text-sm text-muted">{t("crash.reference", { digest: error.digest })}</p> : null}
          <div className="mt-2 flex flex-wrap gap-3">
            <Button onClick={reset}>{t("common.retry")}</Button>
            <Button variant="secondary" onClick={() => window.location.assign("/")}>
              {t("crash.home")}
            </Button>
          </div>
        </main>
      </body>
    </html>
  );
}
