// EXP-INT-*: the invoice export against a real database: paging, order, scope and language.
// @covers: /api/invoices/export (route handlers called in-process; scripts/e2e-coverage-check.mjs)
import { beforeEach, describe, expect, it, vi } from "vitest";

import { GET } from "@/app/api/invoices/export/route";
import { clearRateLimiters } from "@/lib/rate-limit";

import { excelDate, readXlsx } from "../../helpers/xlsx";
import { createInvoice, createUserWithWorkspace, db, request, routeParams, signInAs } from "./harness/fixtures";

vi.mock("next-auth", () => ({ getServerSession: vi.fn() }));

const download = (query: string, headers: Record<string, string> = {}) => GET(request(`/api/invoices/export?${query}`, { headers }), routeParams({}));

beforeEach(() => clearRateLimiters());

describe("EXP-INT-01 invoice export", () => {
  it("contains every invoice once and in order, beyond one page", async () => {
    const { user, organization } = await createUserWithWorkspace();
    const count = 2_345;
    const start = Date.UTC(2026, 0, 1);
    await db.invoice.createMany({
      data: Array.from({ length: count }, (_, index) => ({
        number: `BULK-${String(index).padStart(5, "0")}`,
        client: "Bulk",
        items: [],
        subtotal: index,
        tax: 0,
        total: index,
        currency: index % 2 ? "USD" : "IDR",
        status: "SENT" as const,
        issuedAt: new Date(start),
        // Many rows share a creation time, so the pages depend on the id.
        createdAt: new Date(start + Math.floor(index / 100) * 1_000),
        userId: user.id,
        organizationId: organization.id,
      })),
    });
    const stranger = await createUserWithWorkspace();
    await createInvoice({ userId: stranger.user.id, organizationId: stranger.organization.id, client: "Stranger" });
    signInAs(user);

    const response = await download("format=xlsx&sort=number&dir=asc");
    expect(response.status).toBe(200);
    const [{ rows }] = readXlsx(new Uint8Array(await response.arrayBuffer()));
    expect(rows).toHaveLength(count + 1);
    expect(rows.slice(1).map(([number]) => number.value)).toEqual(Array.from({ length: count }, (_, index) => `BULK-${String(index).padStart(5, "0")}`));
    expect(rows[1_002][5]).toEqual({ type: "number", value: 10.01, format: "#,##0.00" });

    const newest = await (await download("format=csv")).text();
    const numbers = newest.trim().split("\r\n").slice(1).map((line) => line.split(",")[0]);
    expect(new Set(numbers).size).toBe(count);
  });

  it("uses the workspace's calendar and the reader's language, and refuses other workspaces", async () => {
    const { user, organization } = await createUserWithWorkspace();
    await db.organization.update({ where: { id: organization.id }, data: { timeZone: "America/New_York" } });
    const invoice = await createInvoice({ userId: user.id, organizationId: organization.id, status: "PAID", client: "+62 Studio" });
    // 02:00 UTC on 10 March is still 9 March in New York.
    await db.invoice.update({ where: { id: invoice.id }, data: { issuedAt: new Date("2026-03-10T02:00:00Z") } });
    signInAs(user);

    const [{ name, rows }] = readXlsx(new Uint8Array(await (await download("format=xlsx", { "accept-language": "id-ID" })).arrayBuffer()));
    expect(name).toBe("Invoice");
    expect(rows[0].slice(0, 3).map(({ value }) => value)).toEqual(["Nomor Invoice", "Nama Klien", "Status"]);
    expect(rows[1].slice(1, 3).map(({ value }) => value)).toEqual(["+62 Studio", "Lunas"]);
    expect(excelDate(Number(rows[1][3].value))).toBe("2026-03-09");

    signInAs((await createUserWithWorkspace()).user);
    expect((await download(`format=csv&organizationId=${organization.id}`)).status).toBe(403);
    signInAs(null);
    expect((await download("format=csv")).status).toBe(401);
  });
});
