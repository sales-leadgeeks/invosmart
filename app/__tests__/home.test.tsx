// @vitest-environment jsdom
import { render, screen } from "@testing-library/react";
import axe from "axe-core";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const request = vi.hoisted(() => ({ language: "en", signedIn: false }));

vi.mock("next/headers", () => ({
  cookies: async () => ({ get: () => undefined }),
  headers: async () => new Headers({ "accept-language": request.language }),
}));
// React's cache() exists only in the server build, which these tests do not load.
vi.mock("react", async (importOriginal) => ({ ...(await importOriginal<typeof import("react")>()), cache: <T,>(fn: T) => fn }));

vi.mock("@/lib/signed-in", () => ({ isSignedIn: async () => request.signedIn }));

// The compiler of Next.js replaces calls of this with a font. Without it the module has nothing to call.
vi.mock("next/font/local", () => ({ default: () => ({ className: "", variable: "", style: { fontFamily: "" } }) }));

import LandingPage from "@/app/(site)/page";

describe("landing page", () => {
  beforeEach(() => {
    Object.assign(request, { language: "en", signedIn: false });
    vi.stubEnv("REGISTRATION", "open");
  });
  afterEach(() => vi.unstubAllEnvs());

  it.each([
    ["en", "Send the invoice. InvoSmart does the reminding."],
    ["id", "Kirim invoicenya. InvoSmart yang mengingatkan."],
  ])("speaks the visitor's language (%s)", async (language, title) => {
    request.language = language;
    render(await LandingPage());
    expect(screen.getByRole("heading", { level: 1, name: title })).toBeInTheDocument();
  });

  it("leads to registration and to the privacy policy", async () => {
    render(await LandingPage());
    const links = screen.getAllByRole("link").map((link) => link.getAttribute("href"));
    expect(new Set(links)).toEqual(new Set(["/auth/register", "/privacy"]));
  });

  it("leads to sign-in only when a new account needs an invitation", async () => {
    vi.stubEnv("REGISTRATION", "");
    render(await LandingPage());
    const links = screen.getAllByRole("link").map((link) => link.getAttribute("href"));
    expect(new Set(links)).toEqual(new Set(["/auth/login", "/privacy"]));
    expect(screen.queryByText("Start with your next invoice")).toBeNull();
  });

  it("sends someone who is signed in back to the app", async () => {
    request.signedIn = true;
    render(await LandingPage());
    const links = screen.getAllByRole("link").map((link) => link.getAttribute("href"));
    expect(new Set(links)).toEqual(new Set(["/app/dashboard", "/privacy"]));
  });

  it("marks its invoice as an example and adds it up like a real one", async () => {
    render(await LandingPage());
    const invoice = screen.getByRole("region", { name: "Example of an invoice and its history" });
    expect(invoice).toHaveTextContent("Example");
    // 2.400.000 + 8 x 150.000 - 10%, plus 11% PPN
    expect(invoice).toHaveTextContent("Rp 3.862.800");
  });

  it("describes itself truthfully to search engines: no ratings, prices or awards", async () => {
    const { container } = render(await LandingPage());
    const data = JSON.parse(container.querySelector('script[type="application/ld+json"]')!.textContent!);
    expect(Object.keys(data).sort()).toEqual(
      ["@context", "@type", "applicationCategory", "description", "inLanguage", "name", "operatingSystem", "url"].sort(),
    );
  });

  it("has no detectable accessibility violations", async () => {
    const { container } = render(<main>{await LandingPage()}</main>);
    expect((await axe.run(container)).violations).toEqual([]);
  });
});
