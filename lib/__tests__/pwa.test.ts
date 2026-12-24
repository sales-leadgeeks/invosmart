import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import vm from "node:vm";
import { describe, expect, it, vi } from "vitest";

vi.mock("next/headers", () => ({
  cookies: async () => ({ get: () => undefined }),
  headers: async () => new Headers({ "accept-language": "id" }),
}));
// React's cache() exists only in the server build, which these tests do not load.
vi.mock("react", async (importOriginal) => ({ ...(await importOriginal<typeof import("react")>()), cache: <T,>(fn: T) => fn }));

import manifest from "@/app/manifest";
import { GET as serviceWorker } from "@/app/sw.js/route";
import { offlinePage } from "@/lib/pwa/offline-page";

type WorkerEvent = {
  request?: { url: string; method: string; mode: string };
  data?: unknown;
  waitUntil?: (promise: Promise<unknown>) => void;
  respondWith?: (response: Promise<unknown>) => void;
};

/** Runs the served script the way a browser does and records what it touches. */
const startWorker = async ({ online = true, cacheNames = [] as string[] } = {}) => {
  const listeners = new Map<string, (event: WorkerEvent) => void>();
  const cache = { add: vi.fn(async () => undefined), put: vi.fn() };
  const caches = {
    open: vi.fn(async (_name: string) => cache),
    keys: vi.fn(async () => cacheNames),
    delete: vi.fn(async (_name: string) => true),
    match: vi.fn(async (path: string) => (path === "/offline.html" ? "offline page" : undefined)),
  };
  const fetch = vi.fn(async () => {
    if (!online) throw new TypeError("Failed to fetch");
    return "network";
  });
  const self = {
    addEventListener: (name: string, handler: (event: WorkerEvent) => void) => listeners.set(name, handler),
    skipWaiting: vi.fn(),
    clients: { claim: vi.fn() },
  };
  class Request {
    constructor(readonly url: string) {}
  }
  vm.runInNewContext(await (await serviceWorker()).text(), { self, caches, fetch, Request, Response: { error: () => "error" } });

  const dispatch = async (name: string, event: WorkerEvent = {}) => {
    const pending: Promise<unknown>[] = [];
    let response: Promise<unknown> | undefined;
    listeners.get(name)!({ ...event, waitUntil: (promise) => pending.push(promise), respondWith: (value) => (response = value) });
    await Promise.all(pending);
    return response;
  };
  return { cache, caches, fetch, self, dispatch };
};

describe("web app manifest", () => {
  it("offers PNG icons in both sizes, plain and maskable, that exist in public/", async () => {
    const { icons = [] } = await manifest();
    expect(icons.map(({ sizes, purpose }) => `${sizes} ${purpose}`)).toEqual([
      "192x192 any",
      "512x512 any",
      "192x192 maskable",
      "512x512 maskable",
    ]);
    for (const icon of icons) {
      const path = resolve(process.cwd(), "public", icon.src.slice(1));
      expect(existsSync(path), icon.src).toBe(true);
      const png = readFileSync(path);
      expect(png.subarray(1, 4).toString()).toBe("PNG");
      // Width and height in the PNG header.
      expect(`${png.readUInt32BE(16)}x${png.readUInt32BE(20)}`).toBe(icon.sizes);
    }
  });

  it("speaks the visitor's language and keeps the identity of installed apps", async () => {
    expect(await manifest()).toMatchObject({ lang: "id", id: "/app/dashboard", start_url: "/app/dashboard", scope: "/" });
  });
});

describe("service worker", () => {
  it("stores the offline page and nothing else", async () => {
    const { cache, dispatch } = await startWorker();
    await dispatch("install");
    expect(cache.add.mock.calls).toEqual([[expect.objectContaining({ url: "/offline.html" })]]);
  });

  it("never adds a response at runtime, whatever is requested", async () => {
    const { cache, caches, fetch, dispatch } = await startWorker();
    for (const [path, mode] of [
      ["/app/invoices", "navigate"],
      ["/app/invoices?_rsc=1", "cors"],
      ["/api/invoices", "cors"],
      ["/api/invoices/inv_1/pdf", "cors"],
      ["/_next/static/chunk.js", "no-cors"],
    ]) {
      await dispatch("fetch", { request: { url: `https://app.example.test${path}`, method: "GET", mode } });
    }
    // Only page navigations pass through the worker at all.
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(caches.open).not.toHaveBeenCalled();
    expect(cache.add).not.toHaveBeenCalled();
    expect(cache.put).not.toHaveBeenCalled();
  });

  it("answers a failed navigation with the offline page", async () => {
    const { dispatch } = await startWorker({ online: false });
    const request = { url: "https://app.example.test/app/invoices", method: "GET", mode: "navigate" };
    expect(await dispatch("fetch", { request })).toBe("offline page");
    expect(await dispatch("fetch", { request: { ...request, method: "POST" } })).toBeUndefined();
  });

  it("waits for the reader before a new version takes over", async () => {
    const { self, dispatch } = await startWorker();
    await dispatch("install");
    expect(self.skipWaiting).not.toHaveBeenCalled();
    await dispatch("message", { data: "activate" });
    expect(self.skipWaiting).toHaveBeenCalledOnce();
  });

  it("deletes the caches of earlier versions", async () => {
    const { caches, dispatch } = await startWorker({ cacheNames: ["invosmart-v3"] });
    await dispatch("install");
    const [current] = caches.open.mock.calls[0];
    caches.keys.mockResolvedValue(["invosmart-v3", current]);
    await dispatch("activate");
    expect(caches.delete.mock.calls).toEqual([["invosmart-v3"]]);
  });
});

describe("offline page", () => {
  it("contains both languages and depends on no other file", () => {
    const html = offlinePage();
    expect(html).toContain("You are offline");
    expect(html).toContain("Anda sedang offline");
    expect(html).not.toMatch(/<link|<img|src=|url\(/);
  });
});
