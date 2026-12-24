// @vitest-environment jsdom
import { readdirSync } from "node:fs";

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { getServerSession } from "next-auth";

// React's cache() only exists on the server.
vi.mock("react", async (importOriginal) => ({ ...(await importOriginal<typeof import("react")>()), cache: <T,>(fn: T) => fn }));
vi.mock("next-auth", () => ({ getServerSession: vi.fn() }));
vi.mock("@/server/auth", () => ({ authOptions: {} }));
vi.mock("@/lib/i18n/server", () => ({ getI18n: vi.fn() }));
vi.mock("@/lib/db", () => ({ db: { $extends: () => ({}) } }));
vi.mock("next/navigation", () => ({
  redirect: vi.fn((to: string) => {
    throw new Error(`NEXT_REDIRECT:${to}`);
  }),
  notFound: vi.fn(() => {
    throw new Error("NEXT_NOT_FOUND");
  }),
}));

const getServerSessionMock = vi.mocked(getServerSession);

// A signed-in user who is not a platform admin, e.g. the owner of a personal
// workspace that registered an address from the deprecated ADMIN_EMAILS list.
const nonAdmin = { user: { id: "cuid_attacker", email: "owner@example.com" }, expires: "2099-01-01" };

const PAGES = {
  "app/admin": () => import("@/app/app/admin/page"),
  "app/admin/audit-logs": () => import("@/app/app/admin/audit-logs/page"),
  "app/admin/auto-actions": () => import("@/app/app/admin/auto-actions/page"),
  "app/admin/experiments": () => import("@/app/app/admin/experiments/page"),
  "app/admin/experiments/[id]": () => import("@/app/app/admin/experiments/[id]/page"),
  "app/admin/feature-flags": () => import("@/app/app/admin/feature-flags/page"),
  "app/admin/uptime": () => import("@/app/app/admin/uptime/page"),
  "devtools/perf": () => import("@/app/devtools/perf/page"),
  "devtools/ai-tuning": () => import("@/app/devtools/ai-tuning/page"),
  "devtools/ai-learning": () => import("@/app/devtools/ai-learning/page"),
  "devtools/ai-autonomy": () => import("@/app/devtools/ai-autonomy/page"),
  "devtools/ai-federation": () => import("@/app/devtools/ai-federation/page"),
};

type Page = { default: (props: { params: Promise<object>; searchParams: Promise<object> }) => Promise<unknown> };

const open = async (page: () => Promise<unknown>) => {
  const { default: render } = (await page()) as Page;
  return render({ params: Promise.resolve({ id: "1" }), searchParams: Promise.resolve({}) });
};

const pageFiles = (dir: string): string[] =>
  readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = `${dir}/${entry.name}`;
    return entry.isDirectory() ? pageFiles(path) : entry.name === "page.tsx" ? [dir] : [];
  });

describe("platform-admin page and layout gates", () => {
  it("covers every operator page", () => {
    const pages = [...pageFiles("app/app/admin"), ...pageFiles("app/devtools")].map((dir) => dir.replace(/^app\//, ""));
    expect(pages.sort()).toEqual(Object.keys(PAGES).sort());
  });

  beforeEach(() => {
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("ADMIN_USER_IDS", "cuid_admin");
    vi.stubEnv("ADMIN_EMAILS", "owner@example.com");
    vi.spyOn(console, "warn").mockImplementation(() => {});
    getServerSessionMock.mockResolvedValue(nonAdmin);
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
  });

  it.each(Object.entries(PAGES))("%s sends a workspace owner to /app", async (_name, page) => {
    await expect(open(page)).rejects.toThrow("NEXT_REDIRECT:/app");
  });

  it.each(Object.entries(PAGES))("%s sends an anonymous visitor to the login page", async (_name, page) => {
    getServerSessionMock.mockResolvedValue(null);
    await expect(open(page)).rejects.toThrow("NEXT_REDIRECT:/auth/login");
  });

  it("the shared layout checks too", async () => {
    const { default: layout } = await import("@/app/app/admin/layout");
    await expect(layout({ children: null })).rejects.toThrow("NEXT_REDIRECT:/app");
  });
});
