import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { POST } from "@/app/api/ai/theme-suggest/route";

const mocks = vi.hoisted(() => ({ session: vi.fn(), create: vi.fn() }));

vi.mock("next-auth", () => ({ getServerSession: mocks.session }));
vi.mock("@/server/auth", () => ({ authOptions: {} }));
vi.mock("@/lib/workspaces", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/workspaces")>()),
  resolveWorkspaceContextForRequest: async () => ({ userId: "user-1", organizationId: "org-1", role: "MEMBER", membership: null }),
}));
vi.mock("@/lib/workspace-settings", () => ({
  getWorkspaceSettings: async () => ({ name: "Kopi Tiga" }),
  requireOrganization: ({ organizationId }: { organizationId: string }) => organizationId,
}));
vi.mock("@/lib/ai", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/ai")>()),
  createClient: () => ({ chat: { completions: { create: mocks.create } } }),
}));

const suggest = (body: unknown, locale = "id") =>
  POST(
    new NextRequest("http://localhost/api/ai/theme-suggest", {
      method: "POST",
      headers: { "accept-language": locale },
      body: JSON.stringify(body),
    }),
    { params: Promise.resolve({}) },
  );

const answer = (content: string) => mocks.create.mockResolvedValueOnce({ choices: [{ message: { content } }] });

describe("POST /api/ai/theme-suggest", () => {
  beforeEach(() => {
    vi.stubEnv("OPENAI_API_KEY", "test-key");
    mocks.create.mockReset();
    mocks.session.mockResolvedValue({ user: { id: "user-1" } });
  });

  it("suggests one color for the active workspace, in the reader's language", async () => {
    answer('```json\n{"primary":"#5E81AC","label":"Biru teduh","description":"Tenang dan mudah dibaca."}\n```');

    const response = await suggest({ mode: "dark" });

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ data: { primary: "#5e81ac", label: "Biru teduh", description: "Tenang dan mudah dibaca." } });
    const [{ messages }] = mocks.create.mock.calls[0];
    expect(messages[0].content).toContain("in Indonesian");
    expect(messages[1].content).toContain("Kopi Tiga");
  });

  it("explains an answer it cannot use", async () => {
    answer('{"primary":"blue","label":"Blue","description":"A color."}');
    const response = await suggest({ mode: "light" });
    expect(response.status).toBe(422);
    expect((await response.json()).code).toBe("AI_ANSWER_INVALID");
  });

  it("never passes on what the provider said when it failed", async () => {
    mocks.create.mockRejectedValueOnce(new Error("Gemini API error 403: key AIza-secret"));
    const response = await suggest({ mode: "light" });
    expect(response.status).toBe(502);
    const text = await response.text();
    expect(JSON.parse(text).code).toBe("AI_UNAVAILABLE");
    expect(text).not.toMatch(/Gemini|AIza/);
  });

  it("says so when AI is not configured, and asks for a session and a valid mode", async () => {
    expect((await suggest({ mode: "sepia" })).status).toBe(400);
    vi.stubEnv("OPENAI_API_KEY", "");
    vi.stubEnv("GEMINI_API_KEY", "");
    expect((await suggest({ mode: "dark" })).status).toBe(503);
    mocks.session.mockResolvedValue(null);
    expect((await suggest({ mode: "dark" })).status).toBe(401);
    expect(mocks.create).not.toHaveBeenCalled();
  });
});
