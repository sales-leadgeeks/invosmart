import type { Metadata, Viewport } from "next";
import localFont from "next/font/local";
import { cookies } from "next/headers";
import type { CSSProperties, ReactNode } from "react";

import ClientProviders from "@/components/ClientProviders";
import { PWARegister } from "@/components/PWARegister";
import { getI18n, getLocale } from "@/lib/i18n/server";
import { parseTheme, THEME_COOKIE, themeVariables } from "@/lib/theme/colors";

import "./globals.css";
import { baseViewport, themeColor } from "./viewport";

const sans = localFont({
  src: "./fonts/plus-jakarta-sans-latin.woff2",
  weight: "200 800",
  variable: "--font-sans",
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
    metadataBase: new URL(process.env.NEXT_PUBLIC_APP_URL || process.env.NEXTAUTH_URL || "http://localhost:3000"),
    title: { default: title, template: "%s | InvoSmart" },
    description,
    applicationName: "InvoSmart",
    openGraph: { title, description, siteName: "InvoSmart", locale: locale === "id" ? "id_ID" : "en_US", type: "website" },
    twitter: { card: "summary_large_image", title, description },
    manifest: "/manifest.json",
    appleWebApp: { capable: true, title: "InvoSmart", statusBarStyle: "black-translucent" },
    icons: { icon: "/icon.svg", apple: "/icon.svg" },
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
      <body className={`${sans.variable} ${mono.variable} antialiased`}>
        <PWARegister />
        <ClientProviders locale={locale} theme={theme}>
          {children}
        </ClientProviders>
      </body>
    </html>
  );
}
