import type { Metadata, Viewport } from "next";
import localFont from "next/font/local";
import { cookies } from "next/headers";
import type { CSSProperties, ReactNode } from "react";

import { ArtPaints } from "@/components/art/ArtPaints";
import { Ground } from "@/components/layout/Ground";
import ClientProviders from "@/components/ClientProviders";
import { PWARegister } from "@/components/PWARegister";
import { appUrl } from "@/lib/app-url";
import { getI18n, getLocale } from "@/lib/i18n/server";
import { linkPreview } from "@/lib/site-metadata";
import { parseTheme, THEME_COOKIE, themeVariables } from "@/lib/theme/colors";

import "./globals.css";
import "./living-surface.css";
import "./living-surface.theme.css";
import { baseViewport, themeColor } from "./viewport";

/**
 * Not preloaded: on a slow phone it would hold up the stylesheet, and with it
 * the first paint. Next gives Arial the same widths until it is there.
 */
const sans = localFont({
  src: "./fonts/archivo-latin.woff2",
  weight: "400 700",
  variable: "--font-sans",
  display: "swap",
  preload: false,
});

/** Titles and amounts. One width in one weight, because both axes in one file weigh more than these two files. */
const narrow = localFont({
  src: "./fonts/archivo-narrow-latin.woff2",
  weight: "700",
  variable: "--font-narrow",
  display: "swap",
});

const mono = localFont({
  src: "./fonts/geist-mono-latin.woff2",
  weight: "100 900",
  variable: "--font-mono",
  display: "swap",
  preload: false,
});

const readTheme = async () => parseTheme((await cookies()).get(THEME_COOKIE)?.value);

export async function generateMetadata(): Promise<Metadata> {
  const { t, locale } = await getI18n();
  const title = t("meta.title");
  const description = t("meta.description");
  return {
    metadataBase: new URL(appUrl("/")),
    title: { default: title, template: "%s | InvoSmart" },
    description,
    applicationName: "InvoSmart",
    // Private unless a page says otherwise (lib/site-metadata.ts), so a new
    // page can never be indexed by accident.
    robots: { index: false, follow: false },
    ...linkPreview({ title, description, locale }),
    appleWebApp: { capable: true, title: "InvoSmart", statusBarStyle: "default" },
  };
}

export async function generateViewport(): Promise<Viewport> {
  return { ...baseViewport, themeColor: themeColor[(await readTheme()).mode] };
}

export default async function RootLayout({ children }: { children: ReactNode }) {
  const [locale, theme] = await Promise.all([getLocale(), readTheme()]);
  return (
    // The theme provider updates these attributes in the browser.
    <html lang={locale} data-theme={theme.mode} style={themeVariables(theme) as CSSProperties} suppressHydrationWarning>
      <body className={`${sans.variable} ${narrow.variable} ${mono.variable} antialiased`}>
        <Ground />
        <ArtPaints />
        <ClientProviders locale={locale} theme={theme}>
          {children}
          <PWARegister />
        </ClientProviders>
      </body>
    </html>
  );
}
