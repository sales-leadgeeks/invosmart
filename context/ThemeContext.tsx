"use client";

import { useSession } from "next-auth/react";
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";

import { apiRequest } from "@/lib/api/client";
import { DEFAULT_THEME, MODE_BACKGROUND, normalizeHex, serializeTheme, THEME_COOKIE, themeVariables, type ThemeShape } from "@/lib/theme/colors";

export interface ThemeContextValue extends ThemeShape {
  /** Shows a theme and remembers it on this device. */
  updateTheme: (next: Partial<ThemeShape>) => void;
  /** Saves the theme on screen to the account; rejects when that fails. */
  saveTheme: () => Promise<void>;
  /** True until the theme of the account has arrived. */
  isLoading: boolean;
}

export const ThemeContext = createContext<ThemeContextValue | undefined>(undefined);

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

export const ThemeProvider = ({ children, initialTheme = DEFAULT_THEME }: { children: ReactNode; initialTheme?: ThemeShape }) => {
  const { data: session, status } = useSession();
  const userId = session?.user?.id;
  const [theme, setTheme] = useState<ThemeShape>(initialTheme);
  const [loadedFor, setLoadedFor] = useState<string | null>(null);
  const shown = useRef<ThemeShape>(initialTheme);

  const updateTheme = useCallback((next: Partial<ThemeShape>) => {
    const { primary, mode } = shown.current;
    shown.current = { primary: normalizeHex(next.primary, primary), mode: next.mode ?? mode };
    setTheme(shown.current);
    applyThemeToDocument(shown.current);
  }, []);

  // The cookie already painted this page; a signed-in reader's account theme
  // replaces it, so a choice made on another device shows up here.
  useEffect(() => {
    if (!userId) return;
    const controller = new AbortController();
    void apiRequest<ThemeShape>("/api/user/theme", { signal: controller.signal })
      .then((saved) => {
        if (!controller.signal.aborted) updateTheme(saved);
      })
      // Offline or signed out: the theme of the cookie stays.
      .catch(() => undefined)
      .finally(() => {
        if (!controller.signal.aborted) setLoadedFor(userId);
      });
    return () => controller.abort();
  }, [updateTheme, userId]);

  const saveTheme = useCallback(async () => {
    const { primary, mode } = shown.current;
    await apiRequest("/api/user/theme", { method: "PUT", body: { themePrimary: primary, themeMode: mode } });
  }, []);

  const isLoading = status === "loading" || (userId !== undefined && loadedFor !== userId);
  const value = useMemo<ThemeContextValue>(() => ({ ...theme, updateTheme, saveTheme, isLoading }), [isLoading, saveTheme, theme, updateTheme]);

  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
};

export const useTheme = () => {
  const context = useContext(ThemeContext);
  if (!context) {
    throw new Error("useTheme must be used within a ThemeProvider");
  }
  return context;
};
