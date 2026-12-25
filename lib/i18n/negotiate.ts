import type { NextRequest } from "next/server";

import { DEFAULT_LOCALE, isValidLocale, LOCALE_COOKIE, type Locale } from "./core";

/** First supported language of an Accept-Language header. */
export const matchAcceptLanguage = (header: string | null | undefined): Locale | null => {
  const ranked = (header ?? "")
    .split(",")
    .map((entry) => {
      const [tag, ...parameters] = entry.trim().split(";");
      const quality = parameters.map((parameter) => /^\s*q=([\d.]+)$/.exec(parameter)?.[1]).find(Boolean);
      return { language: tag.toLowerCase().split("-")[0], quality: quality ? Number(quality) : 1 };
    })
    .filter(({ quality }) => quality > 0)
    .sort((left, right) => right.quality - left.quality);
  // "in" is the pre-1989 code for Indonesian that some Android versions send.
  const match = ranked.map(({ language }) => (language === "in" ? "id" : language)).find(isValidLocale);
  return match ?? null;
};

/** The choice the reader stored, else what the browser asks for, else English. */
export const chooseLocale = (stored: string | undefined, acceptLanguage: string | null): Locale =>
  isValidLocale(stored) ? stored : (matchAcceptLanguage(acceptLanguage) ?? DEFAULT_LOCALE);

/** The reader's language in a route handler; server components use getLocale(). */
export const localeOf = (request: NextRequest): Locale =>
  chooseLocale(request.cookies.get(LOCALE_COOKIE)?.value, request.headers.get("accept-language"));
