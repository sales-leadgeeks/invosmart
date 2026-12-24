import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { buildCacheKey, setCachedThemeSuggestion } from "@/lib/cache/theme-suggestions";
import { db } from "@/lib/db";
import { actAsMember } from "@/test/helpers/member";

const getServerSessionMock = vi.fn();
const createMock = vi.fn();
const redisGetMock = vi.fn();
const redisSetMock = vi.fn();

vi.mock("next-auth", () => ({
  getServerSession: (...args: unknown[]) => getServerSessionMock(...args),
}));

vi.mock("@/server/auth", () => ({ authOptions: {} }));

vi.mock("@/lib/ai", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/ai")>()),
  createClient: () => ({ chat: { completions: { create: createMock } } }),
}));

vi.mock("@/lib/redis", () => ({ getRedis: () => ({ get: redisGetMock, set: redisSetMock, pipeline: () => { throw new Error("no counter"); } }) }));

const suggest = (brandName = "Acme Studio") =>
  new NextRequest("http://localhost/api/ai/theme-suggest", {
    method: "POST",
    body: JSON.stringify({ brandName, preferredMode: "dark" }),
  });

describe("POST /api/ai/theme-suggest", () => {
  beforeEach(() => {
    getServerSessionMock.mockReset();
    createMock.mockReset();
    actAsMember(db);
    redisGetMock.mockReset();
    redisSetMock.mockReset();
    redisGetMock.mockResolvedValue(null);
    process.env.OPENAI_API_KEY = "test-key";
    process.env.GEMINI_API_KEY = "";
  });

  it("menghasilkan rekomendasi tema ketika respons AI valid", async () => {
    const { POST } = await import("@/app/api/ai/theme-suggest/route");

    getServerSessionMock.mockResolvedValueOnce({ user: { id: "user-1" } });

    createMock.mockResolvedValueOnce({
      choices: [
        {
          message: {
            content: JSON.stringify({
              primary: "#5E81AC",
              accent: "#88C0D0",
              label: "Nordic Calm",
              description: "Palet lembut dengan nuansa Nordik yang profesional.",
            }),
          },
        },
      ],
    });

    const request = suggest();

    redisGetMock.mockResolvedValueOnce(null);

    const response = await POST(request, { params: Promise.resolve({}) });

    expect(response.status).toBe(200);
    const body = await response.json();

    expect(body.data).toMatchObject({
      primary: "#5e81ac",
      accent: "#88c0d0",
      label: "Nordic Calm",
    });
    expect(createMock).toHaveBeenCalledTimes(1);
  });

  it("menggunakan cache ketika tersedia", async () => {
    const { POST } = await import("@/app/api/ai/theme-suggest/route");

    getServerSessionMock.mockResolvedValueOnce({ user: { id: "user-1" } });

    const cacheKey = buildCacheKey("Acme Studio", "dark", undefined);
    await setCachedThemeSuggestion(cacheKey, {
      primary: "#123456",
      accent: "#654321",
      label: "Cached Theme",
      description: "Diambil dari cache",
    });

    const request = suggest();

    redisGetMock.mockResolvedValueOnce({
      primary: "#123456",
      accent: "#654321",
      label: "Cached Theme",
      description: "Diambil dari cache",
    });

    const response = await POST(request, { params: Promise.resolve({}) });
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(body.cached).toBe(true);
    expect(body.data).toMatchObject({ label: "Cached Theme" });
    expect(createMock).not.toHaveBeenCalled();
  });
  it.each([
    ["the provider fails", () => createMock.mockRejectedValueOnce(new Error("Gemini API error 403: key AIza-secret")), 502, "AI_UNAVAILABLE"],
    ["the answer has no colours", () => createMock.mockResolvedValueOnce({ choices: [{ message: { content: "{}" } }] }), 422, "AI_ANSWER_INVALID"],
    ["no key is set", () => (process.env.OPENAI_API_KEY = ""), 503, "AI_NOT_CONFIGURED"],
  ])("answers with a stable code when %s, never with the provider's text", async (_case, arrange, status, code) => {
    const { POST } = await import("@/app/api/ai/theme-suggest/route");
    getServerSessionMock.mockResolvedValueOnce({ user: { id: "user-1" } });
    arrange();

    const response = await POST(suggest("Uncached Brand"), { params: Promise.resolve({}) });
    const text = await response.text();

    expect(response.status).toBe(status);
    expect(JSON.parse(text).code).toBe(code);
    expect(text).not.toMatch(/Gemini|AIza/);
  });
});
