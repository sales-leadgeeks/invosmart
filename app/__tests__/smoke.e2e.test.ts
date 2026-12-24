import type { PrismaClient } from "@prisma/client";
import { getServerSession } from "next-auth";
import { NextRequest } from "next/server";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import { clearRateLimiters } from "@/lib/rate-limit";

vi.mock("@/lib/db", async () => {
  const { PrismaClient } = await import("@prisma/client");
  const db = new PrismaClient();
  return { db };
});

vi.mock("@/lib/hash", () => ({
  hash: vi.fn(async (value: string) => `hashed-${value}`),
  verify: vi.fn(),
}));

vi.mock("@/lib/after-response", () => ({ afterResponse: vi.fn() }));
vi.mock("@/server/auth", () => ({ authOptions: {} }));

const getServerSessionMock = vi.mocked(getServerSession);

let db: PrismaClient;

describe("Smoke tests for critical routes", () => {
  beforeAll(async () => {
    ({ db } = (await import("@/lib/db")) as unknown as { db: PrismaClient });
  });

  beforeEach(() => {
    getServerSessionMock.mockReset();
    clearRateLimiters();

    db.user.findUnique.mockReset();
    db.user.create.mockReset();
    db.invoice.findMany.mockReset();
    db.invoice.groupBy.mockReset();
  });

  it("registers a new user via /api/auth/register", async () => {
    const { POST } = await import("@/app/api/auth/register/route");

    db.user.findUnique.mockResolvedValueOnce(null);
    db.user.create.mockResolvedValueOnce({
      id: "user-1",
      email: "tester@example.com",
      password: "hashed",
      name: "Tester",
    } as never);
    db.organization.create.mockResolvedValueOnce({ id: "org-1", name: "Tester's Workspace" } as never);
    db.membership.findFirst.mockResolvedValueOnce(null);

    const request = new NextRequest("http://localhost/api/auth/register", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        name: "Tester",
        email: "tester@example.com",
        password: "rahasia1234",
      }),
    });

    const response = await POST(request);
    expect(response.status).toBe(201);
  });

  it("loads dashboard insights with 200 OK", async () => {
    const { GET } = await import("@/app/api/insight/revenue/route");

    getServerSessionMock.mockResolvedValueOnce({
      user: { id: "user-1" },
      expires: new Date("2025-01-01T00:00:00.000Z").toISOString(),
    } as never);

    db.invoice.groupBy.mockResolvedValueOnce([{ currency: "IDR", _count: { _all: 1 } }] as never);
    db.user.findUnique.mockResolvedValue({ id: "user-1", activeOrganizationId: "org-1" } as never);
    db.membership.findUnique.mockResolvedValue({ id: "m-1", organizationId: "org-1", userId: "user-1", role: "OWNER" } as never);
    // The database adds the amounts up (test/integration/db/insight.test.ts checks them).
    db.$queryRaw.mockResolvedValue([] as never);

    const response = await GET(new NextRequest("http://localhost/api/insight/revenue"), { params: Promise.resolve({}) });
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({ currency: "IDR", revenue: [0, 0, 0, 0, 0, 0], topClient: null });
  });

  it("fetches invoices via /api/invoices with 200 OK", async () => {
    const { GET } = await import("@/app/api/invoices/route");

    getServerSessionMock.mockResolvedValueOnce({
      user: { id: "user-1" },
      expires: new Date("2025-01-01T00:00:00.000Z").toISOString(),
    } as never);

    db.invoice.findMany.mockResolvedValueOnce([]);
    db.invoice.groupBy.mockResolvedValue([]);

    const response = await GET(new NextRequest("http://localhost/api/invoices"), { params: Promise.resolve({}) });
    expect(response.status).toBe(200);
  });
});
