"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";

import { trackEvent } from "@/lib/telemetry";
import { csrfFetch } from "@/lib/security/csrf-client";
import {
  DEFAULT_THEME,
  MODE_BACKGROUND,
  normalizeHex,
  serializeTheme,
  THEME_COOKIE,
  themeVariables,
  type ThemeMode,
  type ThemeShape,
} from "@/lib/theme/colors";

export { DEFAULT_THEME };

export interface ThemeContextValue extends ThemeShape {
  updateTheme: (next: Partial<ThemeShape>, options?: { persist?: boolean }) => Promise<void> | void;
  saveTheme: () => Promise<void>;
  resetTheme: () => Promise<void>;
  applyAiTheme: (
    suggestion: { primary: string; accent: string; mode?: ThemeMode | null | undefined },
    options?: { persist?: boolean },
  ) => Promise<void>;
  isLoading: boolean;
  isSaving: boolean;
}

const STORAGE_KEY = "invosmart.theme";

export const ThemeContext = createContext<ThemeContextValue | undefined>(undefined);

const normalizeMode = (mode: string | null | undefined): ThemeMode => (mode === "light" ? "light" : "dark");

const applyThemeToDocument = (theme: ThemeShape) => {
  const root = document.documentElement;
  for (const [name, value] of Object.entries(themeVariables(theme))) root.style.setProperty(name, value);
  root.dataset.theme = theme.mode;
  document.querySelectorAll('meta[name="theme-color"]').forEach((meta) => {
    meta.setAttribute("content", MODE_BACKGROUND[theme.mode]);
  });
  // The server renders the next page with this theme, so there is no flash.
  const secure = window.location.protocol === "https:" ? "; Secure" : "";
  document.cookie = `${THEME_COOKIE}=${serializeTheme(theme)}; Path=/; Max-Age=31536000; SameSite=Lax${secure}`;
};

const loadStoredTheme = (): ThemeShape | null => {
  if (typeof window === "undefined") {
    return null;
  }

  try {
    const stored = window.localStorage.getItem(STORAGE_KEY);
    if (!stored) {
      return null;
    }

    const parsed = JSON.parse(stored) as Partial<ThemeShape> | null;
    if (!parsed) {
      return null;
    }

    return {
      primary: normalizeHex(parsed.primary, DEFAULT_THEME.primary),
      accent: normalizeHex(parsed.accent, DEFAULT_THEME.accent),
      mode: normalizeMode(parsed.mode),
    } satisfies ThemeShape;
  } catch {
    return null;
  }
};

const persistTheme = (theme: ThemeShape) => {
  if (typeof window === "undefined") {
    return;
  }

  window.localStorage.setItem(STORAGE_KEY, JSON.stringify(theme));
};

export const ThemeProvider = ({
  children,
  initialTheme = DEFAULT_THEME,
}: {
  children: React.ReactNode;
  initialTheme?: ThemeShape;
}) => {
  const [theme, setTheme] = useState<ThemeShape>(initialTheme);
  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const stateRef = useRef<ThemeShape>(initialTheme);
  const isMountedRef = useRef(false);

  const setAndApplyTheme = useCallback((next: ThemeShape) => {
    const normalized: ThemeShape = {
      primary: normalizeHex(next.primary, DEFAULT_THEME.primary),
      accent: normalizeHex(next.accent, DEFAULT_THEME.accent),
      mode: normalizeMode(next.mode),
    };

    stateRef.current = normalized;
    setTheme(normalized);
    applyThemeToDocument(normalized);
    persistTheme(normalized);
  }, []);

  useEffect(() => {
    const stored = loadStoredTheme();
    if (stored) {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- pre-existing mount/sync effect newly flagged by eslint-plugin-react-hooks 7.1; refactor tracked separately
      setAndApplyTheme(stored);
    } else {
      setAndApplyTheme(DEFAULT_THEME);
    }
    setIsLoading(false);
    isMountedRef.current = true;
  }, [setAndApplyTheme]);

  useEffect(() => {
    if (!isMountedRef.current) {
      return;
    }

    if (typeof window === "undefined") {
      return;
    }

    let cancelled = false;
    const controller = new AbortController();

    const fetchTheme = async () => {
      try {
        const response = await fetch("/api/user/theme", {
          method: "GET",
          headers: { "Content-Type": "application/json" },
          signal: controller.signal,
          cache: "no-store",
          credentials: "same-origin",
        });

        if (!response.ok) {
          if (response.status === 401 || response.status === 403) {
            return;
          }
          return;
        }

        const payload = (await response.json()) as {
          data?: { primary?: string | null; accent?: string | null; mode?: ThemeMode };
        };

        if (cancelled || !payload?.data) {
          return;
        }

        setAndApplyTheme({
          primary: normalizeHex(payload.data.primary ?? undefined, DEFAULT_THEME.primary),
          accent: normalizeHex(payload.data.accent ?? undefined, DEFAULT_THEME.accent),
          mode: normalizeMode(payload.data.mode),
        });
      } catch {
        /* noop */
      }
    };

    fetchTheme();

    return () => {
      cancelled = true;
      controller.abort();
    };
  }, [setAndApplyTheme]);

  const handlePersist = useCallback(
    async (current: ThemeShape) => {
      if (typeof window === "undefined") {
        return;
      }

      setIsSaving(true);
      try {
        const response = await csrfFetch("/api/user/theme", {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          credentials: "same-origin",
          body: JSON.stringify({
            themePrimary: current.primary.toLowerCase(),
            themeAccent: current.accent.toLowerCase(),
            themeMode: current.mode,
          }),
        });

        if (!response.ok) {
          // Silently ignore unauthenticated responses to keep client-side theme working offline.
          if (response.status === 401 || response.status === 403) {
            return;
          }
        }
      } catch {
        // Ignore network errors to avoid breaking the UI while offline.
      } finally {
        trackEvent("theme_saved", {
          primary: current.primary,
          accent: current.accent,
          mode: current.mode,
        });
        setIsSaving(false);
      }
    },
    [],
  );

  const updateTheme = useCallback<ThemeContextValue["updateTheme"]>(
    async (next, options) => {
      const merged: ThemeShape = {
        primary: normalizeHex(next.primary ?? stateRef.current.primary, stateRef.current.primary),
        accent: normalizeHex(next.accent ?? stateRef.current.accent, stateRef.current.accent),
        mode: normalizeMode(next.mode ?? stateRef.current.mode),
      };

      setAndApplyTheme(merged);

      if (options?.persist) {
        await handlePersist(merged);
      }
    },
    [handlePersist, setAndApplyTheme],
  );

  const saveTheme = useCallback(async () => {
    await handlePersist(stateRef.current);
  }, [handlePersist]);

  const resetTheme = useCallback(async () => {
    const normalizedDefault = {
      primary: DEFAULT_THEME.primary,
      accent: DEFAULT_THEME.accent,
      mode: DEFAULT_THEME.mode,
    } as const;

    setAndApplyTheme(normalizedDefault);
    await handlePersist(normalizedDefault);
    trackEvent("theme_reset", normalizedDefault);
  }, [handlePersist, setAndApplyTheme]);

  const applyAiTheme = useCallback<ThemeContextValue["applyAiTheme"]>(
    async (suggestion, options) => {
      const merged: ThemeShape = {
        primary: normalizeHex(suggestion.primary, stateRef.current.primary),
        accent: normalizeHex(suggestion.accent, stateRef.current.accent),
        mode: suggestion.mode ? normalizeMode(suggestion.mode) : stateRef.current.mode,
      };

      setAndApplyTheme(merged);
      trackEvent("theme_ai_applied", {
        primary: merged.primary,
        accent: merged.accent,
        mode: merged.mode,
        persisted: Boolean(options?.persist),
      });

      if (options?.persist) {
        await handlePersist(merged);
      }
    },
    [handlePersist, setAndApplyTheme],
  );

  const value = useMemo<ThemeContextValue>(
    () => ({
      ...theme,
      updateTheme,
      saveTheme,
      resetTheme,
      applyAiTheme,
      isLoading,
      isSaving,
    }),
    [applyAiTheme, isLoading, isSaving, resetTheme, saveTheme, theme, updateTheme],
  );

  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
};

export const useTheme = () => {
  const context = useContext(ThemeContext);
  if (!context) {
    throw new Error("useTheme must be used within a ThemeProvider");
  }
  return context;
};
