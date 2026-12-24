// @vitest-environment jsdom
import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import AppError from "@/app/app/error";
import PublicError from "@/app/error";
import { I18nProvider } from "@/lib/i18n";

const refresh = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh }) }));
vi.mock("next-auth/react", async () => vi.importActual("../../test/mocks/next-auth-react"));

const error = Object.assign(new Error('relation "Invoice" does not exist'), { digest: "4711" });

describe("error pages", () => {
  it.each([
    { Page: AppError, locale: "en", title: "Something went wrong", retry: "Try again", home: "Go to the dashboard", href: "/app/dashboard" },
    { Page: PublicError, locale: "id", title: "Terjadi kesalahan", retry: "Coba lagi", home: "Ke beranda", href: "/" },
  ] as const)("offer a retry and a way out without showing the error ($locale)", ({ Page, locale, title, retry, home, href }) => {
    const reset = vi.fn();
    const { container } = render(
      <I18nProvider initialLocale={locale}>
        <Page error={error} reset={reset} />
      </I18nProvider>,
    );
    expect(screen.getByRole("heading", { level: 1, name: title })).toBeInTheDocument();
    expect(container).toHaveTextContent("4711");
    expect(container).not.toHaveTextContent("relation");
    expect(screen.getByRole("link", { name: home })).toHaveAttribute("href", href);

    fireEvent.click(screen.getByRole("button", { name: retry }));
    expect(refresh).toHaveBeenCalled();
    expect(reset).toHaveBeenCalledOnce();
  });
});
