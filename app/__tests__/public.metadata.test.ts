import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const request = vi.hoisted(() => ({ language: "en" }));

vi.mock("next/headers", () => ({
  cookies: async () => ({ get: () => undefined }),
  headers: async () => new Headers({ "accept-language": request.language }),
}));
vi.mock("next/font/local", () => ({ default: () => ({ className: "", variable: "" }) }));
// React's cache() exists only in the server build, which these tests do not load.
vi.mock("react", async (importOriginal) => ({ ...(await importOriginal<typeof import("react")>()), cache: <T,>(fn: T) => fn }));

import { existsSync } from "node:fs";
import { resolve } from "node:path";

import { generateMetadata as landing } from "@/app/(site)/page";
import { generateMetadata as privacy } from "@/app/(site)/privacy/page";
import { generateMetadata as terms } from "@/app/(site)/terms/page";
import { generateMetadata as login } from "@/app/auth/login/page";
import { generateMetadata as register } from "@/app/auth/register/page";
import { generateMetadata as root } from "@/app/layout";
import robots from "@/app/robots";
import sitemap from "@/app/sitemap";
import nextConfig from "@/next.config";

beforeEach(() => {
  request.language = "en";
  vi.stubEnv("NEXT_PUBLIC_APP_URL", "https://invosmart.test");
  vi.stubEnv("REGISTRATION", "open");
});
afterEach(() => vi.unstubAllEnvs());

describe("search engines", () => {
  it("may not index a page unless it opts in", async () => {
    expect((await root()).robots).toEqual({ index: false, follow: false });
  });

  it("index each public page once, under one address for both languages", async () => {
    for (const [generate, path] of [
      [landing, "/"],
      [login, "/auth/login"],
      [register, "/auth/register"],
      [privacy, "/privacy"],
      [terms, "/terms"],
    ] as const) {
      const metadata = await generate();
      expect(metadata.robots).toEqual({ index: true, follow: true });
      expect(metadata.alternates).toEqual({ canonical: path });
    }
  });

  it("do not find registration when a new account needs an invitation", async () => {
    vi.stubEnv("REGISTRATION", "");
    expect((await register()).robots).toBeUndefined();
    expect(sitemap().map(({ url }) => new URL(url).pathname)).toEqual(["/", "/auth/login", "/privacy", "/terms"]);
  });

  it("find the public pages in the sitemap and nothing private", () => {
    expect(sitemap().map(({ url }) => url)).toEqual([
      "https://invosmart.test/",
      "https://invosmart.test/auth/login",
      "https://invosmart.test/auth/register",
      "https://invosmart.test/privacy",
      "https://invosmart.test/terms",
    ]);
    expect(robots()).toEqual({
      rules: { userAgent: "*", disallow: ["/api/", "/app/", "/devtools/"] },
      sitemap: "https://invosmart.test/sitemap.xml",
    });
  });
});

describe("link previews", () => {
  it.each(["en", "id"])("use an image that exists (%s)", async (language) => {
    request.language = language;
    const { openGraph } = await privacy();
    const [image] = openGraph?.images as Array<{ url: string }>;
    expect(image.url).toBe(`/og/${language}.png`);
    expect(existsSync(resolve(process.cwd(), "public", image.url.slice(1)))).toBe(true);
  });
});

describe("response headers", () => {
  /** Next applies the rules in order; for the same header the last match wins. */
  const headerFor = async (path: string, name: string) => {
    const rules = (await nextConfig.headers?.()) ?? [];
    const matching = rules.filter(({ source }) =>
      new RegExp(`^${source.replace("/:path*", "(/.*)?").replace(/:folder(\(.*?\))\/:file\*/, "$1/.*")}$`).test(path),
    );
    return matching.flatMap(({ headers }) => headers).filter(({ key }) => key === name).at(-1)?.value;
  };

  it.each([
    "/share/inv_1",
    "/receipts/r_1/verify",
    "/share/clients/c_1",
    "/share/quotes/q_1",
    "/auth/reset",
    "/app/workspace-invitations/accept",
  ])("send no referrer from the signed address %s", async (path) => {
    expect(await headerFor(path, "Referrer-Policy")).toBe("no-referrer");
  });

  it("keep the usual policy elsewhere", async () => {
    expect(await headerFor("/app/invoices", "Referrer-Policy")).toBe("strict-origin-when-cross-origin");
    expect(await headerFor("/privacy", "Referrer-Policy")).toBe("strict-origin-when-cross-origin");
  });

  it("keep API answers out of search results", async () => {
    expect(await headerFor("/api/invoices/inv_1", "X-Robots-Tag")).toBe("noindex, nofollow");
  });

  it("leave the caching of the service worker to its route", async () => {
    expect(await headerFor("/sw.js", "Cache-Control")).toBeUndefined();
  });
});
