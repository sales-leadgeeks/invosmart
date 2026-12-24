"use client";

import { SessionProvider } from "next-auth/react";
import type { ReactNode } from "react";

import { TelemetryProvider } from "@/components/telemetry/TelemetryProvider";
import { AiOptimizerProvider } from "@/context/AiOptimizerContext";
import { ThemeProvider } from "@/context/ThemeContext";
import { ToastProvider } from "@/context/ToastContext";
import { I18nProvider, type Locale } from "@/lib/i18n";
import type { ThemeShape } from "@/lib/theme/colors";

type ClientProvidersProps = { children: ReactNode; locale?: Locale; theme?: ThemeShape };

export default function ClientProviders({ children, locale, theme }: ClientProvidersProps) {
  return (
    <SessionProvider>
      <I18nProvider initialLocale={locale}>
        <TelemetryProvider>
          <ThemeProvider initialTheme={theme}>
            <AiOptimizerProvider>
              <ToastProvider>{children}</ToastProvider>
            </AiOptimizerProvider>
          </ThemeProvider>
        </TelemetryProvider>
      </I18nProvider>
    </SessionProvider>
  );
}
