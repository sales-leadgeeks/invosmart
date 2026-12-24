import { cookies, headers } from "next/headers";
import { cache } from "react";

import { createTranslator, LOCALE_COOKIE, type Locale, type Translate } from "./core";
import { createFormatter, type Formatter } from "./format";
import { chooseLocale } from "./negotiate";

/** The reader's language: their choice (cookie), else the browser's, else English. */
export const getLocale = cache(
  async (): Promise<Locale> => chooseLocale((await cookies()).get(LOCALE_COOKIE)?.value, (await headers()).get("accept-language")),
);

/** For server components and route handlers. Client components use useTranslation(). */
export const getI18n = async (timeZone?: string): Promise<{ locale: Locale; t: Translate; format: Formatter }> => {
  const locale = await getLocale();
  return { locale, t: createTranslator(locale), format: createFormatter(locale, timeZone) };
};
