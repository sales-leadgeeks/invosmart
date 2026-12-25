// @vitest-environment jsdom
import { act, renderHook, waitFor } from "@testing-library/react";
import { useSession } from "next-auth/react";
import type { ReactNode } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { I18nProvider, LOCALE_COOKIE, useTranslation } from "@/lib/i18n";

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }) }));

const signIn = () =>
  vi.mocked(useSession).mockReturnValue({ data: { user: { id: "user-1" }, expires: "" }, status: "authenticated", update: vi.fn() });

const stubFetch = (response: Response) => {
  const fetchMock = vi.fn().mockResolvedValue(response);
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
};

const render = () =>
  renderHook(() => useTranslation(), { wrapper: ({ children }: { children: ReactNode }) => <I18nProvider>{children}</I18nProvider> });

describe("I18nProvider", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.mocked(useSession).mockReturnValue({ data: null, status: "unauthenticated", update: vi.fn() });
    document.cookie = `${LOCALE_COOKIE}=; Max-Age=0; Path=/`;
  });

  it("remembers a visitor's language in the cookie without calling the account API", async () => {
    const fetchMock = stubFetch(Response.json({}));
    const { result } = render();

    await act(() => result.current.setLocale("id"));

    expect(result.current.locale).toBe("id");
    expect(document.cookie).toContain(`${LOCALE_COOKIE}=id`);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("uses the language saved on the account on a new device", async () => {
    signIn();
    stubFetch(Response.json({ data: { locale: "id" } }));

    const { result } = render();

    await waitFor(() => expect(result.current.locale).toBe("id"));
  });

  it("keeps the language chosen on this device", async () => {
    signIn();
    document.cookie = `${LOCALE_COOKIE}=en; Path=/`;
    const fetchMock = stubFetch(Response.json({ data: { locale: "id" } }));

    const { result } = render();

    expect(result.current.locale).toBe("en");
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("reports a language that could not be saved on the account", async () => {
    signIn();
    stubFetch(new Response(null, { status: 500 }));
    const { result } = render();

    await act(() => expect(result.current.setLocale("id")).rejects.toThrow("locale_not_saved"));
  });
});
