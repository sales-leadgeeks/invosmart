// @vitest-environment jsdom
import { act, fireEvent, render, screen } from "@testing-library/react";

import { I18nProvider } from "@/lib/i18n/context";
import { useTranslation } from "@/lib/i18n";
import { LOCALE_COOKIE } from "@/lib/i18n/core";

vi.mock("next-auth/react", () => ({ useSession: () => ({ data: { user: { id: "user-1" } }, status: "authenticated" }) }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }) }));

const Probe = () => {
  const { locale, setLocale } = useTranslation();
  return <button onClick={() => void setLocale("id")}>{locale}</button>;
};

const json = (locale: string) => new Response(JSON.stringify({ data: { locale } }), { status: 200 });

describe("I18nProvider on a device without a language cookie", () => {
  let answerSaved: (response: Response) => void;

  beforeEach(() => {
    document.cookie = `${LOCALE_COOKIE}=; Max-Age=0; Path=/`;
    vi.stubGlobal(
      "fetch",
      vi.fn((_url: string, init?: RequestInit) =>
        init?.method === "PATCH" ? Promise.resolve(json("id")) : new Promise<Response>((resolve) => (answerSaved = resolve)),
      ),
    );
  });
  afterEach(() => vi.unstubAllGlobals());

  it("uses the language saved on the account", async () => {
    render(<I18nProvider initialLocale="en"><Probe /></I18nProvider>);
    await act(async () => answerSaved(json("id")));
    expect(screen.getByRole("button")).toHaveTextContent("id");
  });

  it("keeps a language chosen before the saved one arrived", async () => {
    render(<I18nProvider initialLocale="en"><Probe /></I18nProvider>);
    await act(async () => void fireEvent.click(screen.getByRole("button")));
    await act(async () => answerSaved(json("en")));
    expect(screen.getByRole("button")).toHaveTextContent("id");
  });
});
