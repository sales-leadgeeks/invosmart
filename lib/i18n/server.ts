import { cookies, headers } from "next/headers";
import { cache } from "react";

import { createTranslator, DEFAULT_LOCALE, isValidLocale, LOCALE_COOKIE, type Locale, type Translate } from "./core";
import { createFormatter, type Formatter } from "./format";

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

/** The reader's language: their choice (cookie), else the browser's, else English. */
export const getLocale = cache(async (): Promise<Locale> => {
  const stored = (await cookies()).get(LOCALE_COOKIE)?.value;
  if (isValidLocale(stored)) return stored;
  return matchAcceptLanguage((await headers()).get("accept-language")) ?? DEFAULT_LOCALE;
});

/** For server components and route handlers. Client components use useTranslation(). */
export const getI18n = async (timeZone?: string): Promise<{ locale: Locale; t: Translate; format: Formatter }> => {
  const locale = await getLocale();
  return { locale, t: createTranslator(locale), format: createFormatter(locale, timeZone) };
};
