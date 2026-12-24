import type { NextRequest } from "next/server";

import { createTranslator, DEFAULT_LOCALE, isValidLocale, LOCALE_COOKIE, type Locale } from "./core";
import { createFormatter } from "./format";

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

/** Language of the person who made `request`, for route handlers that answer with a file. */
export const getRequestI18n = (request: NextRequest, timeZone?: string) => {
  const stored = request.cookies.get(LOCALE_COOKIE)?.value;
  const locale = isValidLocale(stored) ? stored : (matchAcceptLanguage(request.headers.get("accept-language")) ?? DEFAULT_LOCALE);
  return { locale, t: createTranslator(locale), format: createFormatter(locale, timeZone) };
};
