// @vitest-environment jsdom
import { render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("next/headers", () => ({
  cookies: async () => ({ get: () => undefined }),
  headers: async () => new Headers({ "accept-language": "en" }),
}));
// React's cache() exists only in the server build, which these tests do not load.
vi.mock("react", async (importOriginal) => ({ ...(await importOriginal<typeof import("react")>()), cache: <T,>(fn: T) => fn }));

import { LegalPage } from "@/components/site/LegalPage";
import { TERMS_OF_SERVICE } from "@/lib/legal/terms";

const highlighted = (container: HTMLElement) => [...container.querySelectorAll("mark")].map((mark) => mark.textContent);

describe("LegalPage", () => {
  afterEach(() => vi.unstubAllEnvs());

  it("is marked as a draft and highlights missing company details", async () => {
    const { container } = render(await LegalPage({ document: TERMS_OF_SERVICE }));
    expect(screen.getByRole("status")).toHaveTextContent("Draft, not reviewed by a lawyer");
    expect(highlighted(container)).toEqual(expect.arrayContaining(["[company name]", "[company address]", "[contact email]"]));
  });

  it("prints the configured company and keeps highlighting what a lawyer has to decide", async () => {
    vi.stubEnv("COMPANY_LEGAL_NAME", "PT Contoh Usaha");
    vi.stubEnv("COMPANY_ADDRESS", "Jl. Contoh No. 1, Jakarta");
    vi.stubEnv("COMPANY_CONTACT_EMAIL", "halo@example.com");
    const { container } = render(await LegalPage({ document: TERMS_OF_SERVICE }));
    expect(container).toHaveTextContent("InvoSmart is run by PT Contoh Usaha, Jl. Contoh No. 1, Jakarta.");
    expect(highlighted(container)).toEqual([
      "[Who receives the money clients pay online, and how and when it is paid out]",
      "[Liability cap]",
      "[court or arbitration body and city]",
    ]);
  });
});
