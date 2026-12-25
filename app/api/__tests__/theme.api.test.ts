import { getServerSession } from "next-auth";
import { NextRequest } from "next/server";
import { afterEach, beforeEach, describe, expect, it, vi, type Mock } from "vitest";

import { GET, PUT } from "@/app/api/user/theme/route";
import { db } from "@/lib/db";

const url = "http://localhost/api/user/theme";
const save = (body: unknown) => PUT(new NextRequest(url, { method: "PUT", body: JSON.stringify(body) }));

describe("/api/user/theme", () => {
  const session = getServerSession as unknown as Mock;

  beforeEach(() => {
    session.mockReset();
    session.mockResolvedValue({ user: { id: "user-1" } });
  });
  afterEach(() => vi.restoreAllMocks());

  it("returns the saved theme, and the default where nothing readable is saved", async () => {
    const find = vi.spyOn(db.user, "findUnique");
    find.mockResolvedValue({ themePrimary: "#123abc", themeMode: "light" } as never);
    expect(await (await GET(new NextRequest(url))).json()).toEqual({ data: { primary: "#123abc", mode: "light" } });
    find.mockResolvedValue({ themePrimary: "teal", themeMode: null } as never);
    expect(await (await GET(new NextRequest(url))).json()).toEqual({ data: { primary: "#1b45ae", mode: "light" } });
    // What the columns hold for someone who never saved a theme.
    find.mockResolvedValue({ themePrimary: "#6366F1", themeMode: "dark" } as never);
    expect(await (await GET(new NextRequest(url))).json()).toEqual({ data: { primary: "#1b45ae", mode: "light" } });
    // The same color, chosen on purpose.
    find.mockResolvedValue({ themePrimary: "#6366f1", themeMode: "dark" } as never);
    expect(await (await GET(new NextRequest(url))).json()).toEqual({ data: { primary: "#6366f1", mode: "dark" } });
  });

  it("saves the color and the mode of the signed-in person", async () => {
    vi.spyOn(db.user, "findUnique").mockResolvedValue({ themePrimary: "#123abc", themeMode: "light" } as never);
    const update = vi.spyOn(db.user, "update").mockResolvedValue({ themePrimary: "#aabbcc", themeMode: "dark" } as never);
    const response = await save({ themePrimary: "#AABBCC", themeMode: "dark" });
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ data: { primary: "#aabbcc", mode: "dark" } });
    expect(update).toHaveBeenCalledWith(expect.objectContaining({ where: { id: "user-1" }, data: { themePrimary: "#aabbcc", themeMode: "dark" } }));
  });

  it("saves the color on screen too when someone's first choice is only a mode", async () => {
    vi.spyOn(db.user, "findUnique").mockResolvedValue({ themePrimary: "#6366F1", themeMode: "dark" } as never);
    vi.spyOn(db.user, "update").mockImplementation((({ data }: { data: object }) => Promise.resolve(data)) as never);
    expect(await (await save({ themeMode: "dark" })).json()).toEqual({ data: { primary: "#1b45ae", mode: "dark" } });
    expect(await (await save({ themePrimary: "#aabbcc" })).json()).toEqual({ data: { primary: "#aabbcc", mode: "light" } });
  });

  it("rejects anything that is not a color or a mode", async () => {
    for (const body of [{ themePrimary: "purple" }, { themePrimary: "#abc" }, { themeMode: "sepia" }, {}]) {
      const response = await save(body);
      expect(response.status).toBe(400);
      expect((await response.json()).code).toBe("INVALID_REQUEST");
    }
  });

  it("needs a session", async () => {
    session.mockResolvedValue(null);
    expect((await GET(new NextRequest(url))).status).toBe(401);
    expect((await save({ themeMode: "dark" })).status).toBe(401);
  });
});
