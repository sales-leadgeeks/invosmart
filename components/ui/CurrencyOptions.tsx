"use client";

import { useTranslation } from "@/lib/i18n";
import { SUPPORTED_CURRENCIES } from "@/lib/money";

/** The options of a currency select, with `current` when it is one we no longer offer. */
export const CurrencyOptions = ({ current }: { current?: string }) => {
  const { t } = useTranslation();
  return (
    <>
      {current && !SUPPORTED_CURRENCIES.some(({ code }) => code === current) ? <option value={current}>{current}</option> : null}
      {SUPPORTED_CURRENCIES.map(({ code }) => (
        <option key={code} value={code}>
          {code} – {t(`currencies.${code}`)}
        </option>
      ))}
    </>
  );
};
