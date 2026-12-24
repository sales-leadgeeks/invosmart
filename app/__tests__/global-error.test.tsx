// @vitest-environment jsdom
import { fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import GlobalError from "@/app/global-error";
import { LOCALE_COOKIE } from "@/lib/i18n/core";

describe("crash page", () => {
  beforeEach(() => {
    // It renders <html>, which the test container cannot hold.
    vi.spyOn(console, "error").mockImplementation(() => undefined);
  });

  afterEach(() => {
    vi.restoreAllMocks();
    document.cookie = `${LOCALE_COOKIE}=; Max-Age=0; Path=/`;
  });

  it.each([
    ["en", "Something went wrong", "Try again"],
    ["id", "Terjadi kesalahan", "Coba lagi"],
  ])("speaks the reader's language and offers a retry (%s)", (locale, title, retry) => {
    document.cookie = `${LOCALE_COOKIE}=${locale}; Path=/`;
    const reset = vi.fn();
    render(<GlobalError error={Object.assign(new Error("boom"), { digest: "123" })} reset={reset} />);

    expect(screen.getByRole("heading", { name: title })).toBeInTheDocument();
    expect(screen.queryByText(/boom/)).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: retry }));
    expect(reset).toHaveBeenCalledOnce();
  });
});
