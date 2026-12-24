"use client";

import { useRouter } from "next/navigation";
import { useSession } from "next-auth/react";
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";

import { csrfFetch } from "@/lib/security/csrf-client";

import { createTranslator, DEFAULT_LOCALE, isValidLocale, LOCALE_COOKIE, type Locale, type Translate } from "./core";
import { createFormatter, type Formatter } from "./format";
import { TimeZoneContext } from "./time-zone";

export type I18nContextValue = {
  locale: Locale;
  setLocale: (locale: Locale) => Promise<void>;
  t: Translate;
};

export const I18nContext = createContext<I18nContextValue | undefined>(undefined);

const readLocaleCookie = (): Locale | null => {
  const entry = document.cookie.split("; ").find((cookie) => cookie.startsWith(`${LOCALE_COOKIE}=`));
  const value = entry?.slice(LOCALE_COOKIE.length + 1);
  return isValidLocale(value) ? value : null;
};

const writeLocaleCookie = (locale: Locale) => {
  const secure = window.location.protocol === "https:" ? "; Secure" : "";
  document.cookie = `${LOCALE_COOKIE}=${locale}; Path=/; Max-Age=31536000; SameSite=Lax${secure}`;
};

type I18nProviderProps = {
  children: ReactNode;
  /** Resolved on the server (lib/i18n/server.ts), so the first paint is right. */
  initialLocale?: Locale;
};

export function I18nProvider({ children, initialLocale = DEFAULT_LOCALE }: I18nProviderProps) {
  const router = useRouter();
  const { data: session, status } = useSession();
  const userId = session?.user?.id;
  const [locale, setLocaleState] = useState<Locale>(initialLocale);

  const apply = useCallback(
    (next: Locale) => {
      writeLocaleCookie(next);
      document.documentElement.lang = next;
      setLocaleState(next);
      // Server components render text too; fetch them again in the new language.
      router?.refresh();
    },
    [router],
  );

  // A first visit on this device: use the language saved on the account, if any.
  useEffect(() => {
    if (!userId || readLocaleCookie()) return;
    let active = true;
    void fetch("/api/user/locale")
      .then((response) => (response.ok ? response.json() : null))
      .then((body: { data?: { locale?: unknown } } | null) => {
        const saved = body?.data?.locale;
        // A language chosen while this request ran wins over the saved one.
        if (!active || !isValidLocale(saved) || readLocaleCookie()) return;
        if (saved === initialLocale) writeLocaleCookie(saved);
        else apply(saved);
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, [apply, initialLocale, userId]);

  const setLocale = useCallback(
    async (next: Locale) => {
      if (!isValidLocale(next)) return;
      apply(next);
      // A visitor without an account: the cookie is enough for them.
      if (status === "unauthenticated") return;
      const response = await csrfFetch("/api/user/locale", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ locale: next }),
      });
      if (!response.ok) throw new Error("locale_not_saved");
    },
    [apply, status],
  );

  const value = useMemo<I18nContextValue>(
    () => ({ locale, setLocale, t: createTranslator(locale) }),
    [locale, setLocale],
  );

  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
}

const fallbackContext: I18nContextValue = {
  locale: DEFAULT_LOCALE,
  setLocale: async () => {},
  t: createTranslator(DEFAULT_LOCALE),
};

export function useTranslation(): I18nContextValue & { format: Formatter } {
  const context = useContext(I18nContext) ?? fallbackContext;
  const timeZone = useContext(TimeZoneContext);
  const format = useMemo(() => createFormatter(context.locale, timeZone), [context.locale, timeZone]);
  return { ...context, format };
}
