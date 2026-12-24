// @vitest-environment jsdom
import { act, renderHook, waitFor } from "@testing-library/react";
import { useSession } from "next-auth/react";
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { ThemeProvider, useTheme } from "@/context/ThemeContext";
import { DEFAULT_THEME, parseTheme, THEME_COOKIE, type ThemeShape } from "@/lib/theme/colors";

vi.mock("next-auth/react", async () => {
  const actual = await vi.importActual("../../test/mocks/next-auth-react");
  return actual;
});

const themeCookie = () => {
  const entry = document.cookie.split("; ").find((cookie) => cookie.startsWith(`${THEME_COOKIE}=`));
  return entry ? parseTheme(entry.slice(THEME_COOKIE.length + 1)) : null;
};

const render = (initialTheme?: ThemeShape) =>
  renderHook(() => useTheme(), {
    wrapper: ({ children }: { children: ReactNode }) => <ThemeProvider initialTheme={initialTheme}>{children}</ThemeProvider>,
  });

const signIn = (id: string) =>
  vi.mocked(useSession).mockReturnValue({ data: { user: { id }, expires: "" }, status: "authenticated", update: vi.fn() });

const light: ThemeShape = { primary: "#0f766e", accent: "#f59e0b", mode: "light" };

describe("ThemeContext", () => {
  beforeEach(() => {
    document.cookie = `${THEME_COOKIE}=; Max-Age=0; Path=/`;
    document.documentElement.removeAttribute("data-theme");
    document.documentElement.style.cssText = "";
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.mocked(useSession).mockReturnValue({ data: null, status: "unauthenticated", update: vi.fn() });
  });

  it("applies new colors and remembers them in the cookie the server reads", () => {
    const { result } = render();

    act(() => void result.current.updateTheme({ primary: "#123456", accent: "#654321" }));

    expect(result.current).toMatchObject({ primary: "#123456", accent: "#654321" });
    expect(themeCookie()).toEqual({ primary: "#123456", accent: "#654321", mode: "dark" });
    expect(document.documentElement.dataset.theme).toBe("dark");
    expect(document.documentElement.style.getPropertyValue("--color-primary")).not.toBe("");
  });

  it("switches to the light mode", () => {
    const { result } = render();

    act(() => void result.current.updateTheme({ mode: "light" }));

    expect(result.current.mode).toBe("light");
    expect(document.documentElement.dataset.theme).toBe("light");
    expect(themeCookie()?.mode).toBe("light");
  });

  it("keeps the theme the server read from the cookie for a signed-out visitor", async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);

    const { result } = render(light);

    expect(result.current).toMatchObject({ ...light, isLoading: false });
    expect(document.documentElement.dataset.theme).toBeUndefined();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("replaces the cookie's theme with the one saved on the account", async () => {
    signIn("user-1");
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(Response.json({ data: light })));

    const { result } = render(DEFAULT_THEME);

    expect(result.current.isLoading).toBe(true);
    await waitFor(() => expect(result.current).toMatchObject({ ...light, isLoading: false }));
    expect(themeCookie()).toEqual(light);
  });

  it("keeps the cookie's theme when the account cannot be reached", async () => {
    signIn("user-1");
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new TypeError("offline")));

    const { result } = render(light);

    await waitFor(() => expect(result.current.isLoading).toBe(false));
    expect(result.current).toMatchObject(light);
  });
});
