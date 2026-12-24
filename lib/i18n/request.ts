import type { NextRequest } from "next/server";

import { createTranslator } from "./core";
import { createFormatter } from "./format";
import { localeOf } from "./negotiate";

/** Language of the person who made `request`, for route handlers that answer with a file. */
export const getRequestI18n = (request: NextRequest, timeZone?: string) => {
  const locale = localeOf(request);
  return { locale, t: createTranslator(locale), format: createFormatter(locale, timeZone) };
};
