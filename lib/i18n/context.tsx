"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { createTranslator, DEFAULT_LOCALE, getTranslation, isValidLocale, type Locale, type Translate } from "./core";
import { csrfFetch } from "@/lib/security/csrf-client";

export const STORAGE_KEY = "invosmart.locale";

export interface I18nContextValue {
  locale: Locale;
  setLocale: (newLocale: Locale) => Promise<void>;
  t: Translate;
  isLoading: boolean;
}

export const I18nContext = createContext<I18nContextValue | undefined>(undefined);

export function I18nProvider({
  children,
  initialLocale,
}: {
  children: React.ReactNode;
  initialLocale?: Locale;
}) {
  const [locale, setLocaleState] = useState<Locale>(() => {
    if (initialLocale && isValidLocale(initialLocale)) {
      return initialLocale;
    }
    return DEFAULT_LOCALE;
  });
  const [isLoading, setIsLoading] = useState<boolean>(true);

  useEffect(() => {
    // Check localStorage first
    if (typeof window !== "undefined") {
      const stored = window.localStorage.getItem(STORAGE_KEY);
      if (isValidLocale(stored)) {
        // eslint-disable-next-line react-hooks/set-state-in-effect -- pre-existing mount/sync effect newly flagged by eslint-plugin-react-hooks 7.1; refactor tracked separately
        setLocaleState(stored);
      }
    }

    // Optionally fetch from API for logged-in user
    let active = true;
    const fetchUserLocale = async () => {
      try {
        const res = await fetch("/api/user/locale", { method: "GET" });
        if (res.ok) {
          const body = await res.json();
          const fetchedLocale = body?.data?.locale ?? body?.locale;
          if (active && isValidLocale(fetchedLocale)) {
            setLocaleState(fetchedLocale);
            if (typeof window !== "undefined") {
              window.localStorage.setItem(STORAGE_KEY, fetchedLocale);
            }
          }
        }
      } catch {
        // Silently ignore network errors for offline support
      } finally {
        if (active) {
          setIsLoading(false);
        }
      }
    };

    fetchUserLocale();

    return () => {
      active = false;
    };
  }, []);

  const setLocale = useCallback(async (newLocale: Locale) => {
    if (!isValidLocale(newLocale)) {
      return;
    }

    setLocaleState(newLocale);
    if (typeof window !== "undefined") {
      window.localStorage.setItem(STORAGE_KEY, newLocale);
      document.documentElement.lang = newLocale;
    }

    try {
      await csrfFetch("/api/user/locale", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ locale: newLocale }),
      });
    } catch {
      // Ignore network errors to avoid blocking UI
    }
  }, []);

  const t = useCallback<Translate>((key, params) => getTranslation(locale, key, params), [locale]);

  const value = useMemo<I18nContextValue>(
    () => ({
      locale,
      setLocale,
      t,
      isLoading,
    }),
    [locale, setLocale, t, isLoading],
  );

  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
}

const fallbackContext: I18nContextValue = {
  locale: DEFAULT_LOCALE,
  setLocale: async () => {},
  t: createTranslator(DEFAULT_LOCALE),
  isLoading: false,
};

export function useTranslation(): I18nContextValue {
  const context = useContext(I18nContext);
  return context ?? fallbackContext;
}
