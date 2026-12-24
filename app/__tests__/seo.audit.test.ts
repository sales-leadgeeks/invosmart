import { describe, expect, it, vi } from "vitest";

const request = vi.hoisted(() => ({ cookies: {} as Record<string, string>, acceptLanguage: "en" }));

vi.mock("next/headers", () => ({
  cookies: async () => ({ get: (name: string) => (name in request.cookies ? { value: request.cookies[name] } : undefined) }),
  headers: async () => new Headers({ "accept-language": request.acceptLanguage }),
}));
vi.mock("next/font/local", () => ({ default: () => ({ className: "", variable: "" }) }));
// React's cache() exists only in the server build, which these tests do not load.
vi.mock("react", async (importOriginal) => ({ ...(await importOriginal<typeof import("react")>()), cache: <T,>(fn: T) => fn }));

import { generateMetadata, generateViewport } from "@/app/layout";
import { LOCALE_COOKIE } from "@/lib/i18n/core";
import { THEME_COOKIE } from "@/lib/theme/colors";

describe("app metadata", () => {
  it.each([
    ["en", "InvoSmart – invoicing for Indonesian businesses", "en_US"],
    ["id-ID,id;q=0.9", "InvoSmart – invoice untuk bisnis Indonesia", "id_ID"],
  ])("describes the app in the visitor's language (%s)", async (acceptLanguage, title, openGraphLocale) => {
    request.cookies = {};
    request.acceptLanguage = acceptLanguage;

    const metadata = await generateMetadata();

    expect(metadata.title).toEqual({ default: title, template: "%s | InvoSmart" });
    expect(metadata.description).toEqual(expect.any(String));
    expect(metadata.openGraph).toMatchObject({ title, description: metadata.description, locale: openGraphLocale });
    expect(metadata.twitter).toMatchObject({ title });
  });

  it("prefers the language the visitor chose over the browser's", async () => {
    request.cookies = { [LOCALE_COOKIE]: "id" };
    request.acceptLanguage = "en";
    expect(await generateMetadata()).toMatchObject({ openGraph: { locale: "id_ID" } });
  });

  it("colors the browser chrome like the stored theme and never blocks zooming", async () => {
    request.cookies = {};
    const dark = await generateViewport();
    request.cookies = { [THEME_COOKIE]: "light.." };
    const light = await generateViewport();
    expect(new Set([dark.themeColor, light.themeColor]).size).toBe(2);
    for (const viewport of [dark, light]) {
      expect(viewport).not.toHaveProperty("maximumScale");
      expect(viewport).not.toHaveProperty("userScalable");
    }
  });
});
