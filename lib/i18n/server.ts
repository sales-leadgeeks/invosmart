import { cookies, headers } from "next/headers";
import { cache } from "react";

import { createTranslator, DEFAULT_LOCALE, isValidLocale, LOCALE_COOKIE, type Locale, type Translate } from "./core";
import { createFormatter, type Formatter } from "./format";
import { matchAcceptLanguage } from "./request";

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
