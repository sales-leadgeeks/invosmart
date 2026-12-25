// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import path from "node:path";

import { render as mount, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  getInvoice: vi.fn(),
  findClient: vi.fn(),
  payments: vi.fn(async (): Promise<unknown[]> => []),
  actions: vi.fn(),
  can: vi.fn(),
  redirect: vi.fn((url: string) => {
    throw new Error(`NEXT_REDIRECT:${url}`);
  }),
  notFound: vi.fn(() => {
    throw new Error("NEXT_NOT_FOUND");
  }),
}));

vi.mock("next/headers", () => ({
  headers: async () => new Headers({ "x-forwarded-for": "203.0.113.9, 10.0.0.1" }),
  cookies: () => {
    throw new Error("page must not read cookies to self-fetch");
  },
}));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh: vi.fn() }), redirect: mocks.redirect, notFound: mocks.notFound }));
vi.mock("@/lib/db", () => ({
  db: { client: { findFirst: mocks.findClient }, payment: { findMany: mocks.payments }, creditNote: { findMany: async () => [] } },
}));
vi.mock("@/lib/invoices/timeline", () => ({ loadTimeline: async () => [] }));
vi.mock("../InvoicePayments", () => ({ InvoicePayments: () => null }));
vi.mock("@/lib/invoices/get-invoice", () => ({ getInvoiceForCurrentUser: mocks.getInvoice }));
vi.mock("@/lib/i18n/server", () => ({ getI18n: vi.fn() }));
vi.mock("@/lib/invoices/page-data", async () => {
  const { createTranslator } = await import("@/lib/i18n/core");
  const { createFormatter } = await import("@/lib/i18n/format");
  return {
    loadAppPage: async () => ({
      t: createTranslator("en"),
      format: createFormatter("en", "Asia/Jakarta"),
      scope: { organizationId: "org-a" },
      can: mocks.can,
    }),
  };
});
vi.mock("../InvoiceActions", () => ({
  InvoiceActions: (props: unknown) => {
    mocks.actions(props);
    return null;
  },
}));

import InvoiceDetailPage from "../page";

const invoice = (overrides: Record<string, unknown> = {}) => ({
  id: "inv-1",
  number: "INV-001",
  client: "PT Kreatif",
  clientId: null,
  items: [{ name: "Design", qty: 2, price: 1_050 }],
  subtotal: 2_100,
  discount: 0,
  tax: 231,
  total: 2_331,
  paid: 0,
  credited: 0,
  voidedAt: null,
  voidReason: null,
  taxes: [{ name: "PPN", rateBps: 1_100, base: 2_100, amount: 231 }],
  taxInclusive: false,
  currency: "USD",
  status: "SENT",
  issuedAt: new Date("2024-11-01T00:00:00.000Z"),
  dueAt: null,
  paidAt: null,
  notes: null,
  emailedAt: null,
  emailLog: [{ to: "secret@example.com" }],
  userId: "user-a",
  organizationId: "org-a",
  ...overrides,
});

const render = async (searchParams: { payment?: string } = {}) =>
  mount(await InvoiceDetailPage({ params: Promise.resolve({ id: "inv-1" }), searchParams: Promise.resolve(searchParams) }));

describe("InvoiceDetailPage", () => {
  const fetchSpy = vi.fn();

  beforeEach(() => {
    vi.clearAllMocks();
    mocks.can.mockReturnValue(true);
    vi.stubGlobal("fetch", fetchSpy);
  });

  it("loads the invoice directly, never calls fetch, and shows its own currency", async () => {
    mocks.getInvoice.mockResolvedValue({ ok: true, invoice: invoice() });

    const { container } = await render();

    expect(fetchSpy).not.toHaveBeenCalled();
    expect(mocks.getInvoice).toHaveBeenCalledWith({ id: "inv-1", ipAddress: "203.0.113.9" });
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("INV-001");
    // Large on top, and as the total below the lines.
    expect(screen.getAllByText("$23.31")).toHaveLength(2);
    expect(container.textContent).not.toContain("Rp");
    expect(container.textContent).toContain("1 Nov 2024");
  });

  it("forwards only the fields the client component uses, not internal columns", async () => {
    mocks.getInvoice.mockResolvedValue({ ok: true, invoice: invoice() });
    mocks.can.mockReturnValue(false);

    const { container } = await render();

    expect(mocks.actions).toHaveBeenCalledWith({
      canWrite: false,
      providers: expect.any(Array),
      invoice: {
        id: "inv-1",
        number: "INV-001",
        client: "PT Kreatif",
        status: "SENT",
        currency: "USD",
        balance: 2_331,
        creditable: 2_331,
        settled: 0,
        recipientEmail: "",
      },
    });
    expect(container.innerHTML).not.toContain("secret@example.com");
  });

  it("looks the client up inside the workspace only", async () => {
    mocks.getInvoice.mockResolvedValue({ ok: true, invoice: invoice({ clientId: "client-1" }) });
    mocks.findClient.mockResolvedValue({ id: "client-1", email: "ap@kreatif.test", address: null });

    await render();

    expect(mocks.findClient).toHaveBeenCalledWith(expect.objectContaining({ where: { id: "client-1", organizationId: "org-a" } }));
    expect(screen.getByRole("link", { name: "PT Kreatif" })).toHaveAttribute("href", "/app/clients/client-1");
    expect(mocks.actions).toHaveBeenCalledWith(expect.objectContaining({ invoice: expect.objectContaining({ recipientEmail: "ap@kreatif.test" }) }));
  });

  it("shows what is left of a partly paid invoice", async () => {
    mocks.getInvoice.mockResolvedValue({ ok: true, invoice: invoice({ paid: 1_000 }) });
    await render();
    expect(screen.getByText("Partially paid")).toBeInTheDocument();
    for (const label of screen.getAllByText("Balance due")) expect(label.nextElementSibling).toHaveTextContent("$13.31");
  });

  it("says a payment is being confirmed when the provider redirects back, without calling it paid", async () => {
    mocks.getInvoice.mockResolvedValue({ ok: true, invoice: invoice() });
    const { container } = await render({ payment: "success" });
    expect(container.textContent).toMatch(/confirm/i);
    expect(screen.queryByText("Paid")).not.toBeInTheDocument();
  });

  it("calls notFound() for a missing or invisible invoice", async () => {
    mocks.getInvoice.mockResolvedValue({ ok: false, reason: "not_found" });
    await expect(render()).rejects.toThrow("NEXT_NOT_FOUND");
  });

  it("redirects unauthenticated viewers to login", async () => {
    mocks.getInvoice.mockResolvedValue({ ok: false, reason: "unauthorized" });
    await expect(render()).rejects.toThrow("NEXT_REDIRECT:/auth/login");
  });

  it("throws on forbidden, as the API-backed page did", async () => {
    mocks.getInvoice.mockResolvedValue({ ok: false, reason: "forbidden" });
    await expect(render()).rejects.toThrow("Failed to load invoice detail");
  });

  it("no longer references fetch, baseUrl or the invoices API in its source", () => {
    const source = readFileSync(path.resolve(__dirname, "../page.tsx"), "utf8");
    expect(source).not.toMatch(/\bfetch\s*\(/);
    expect(source).not.toMatch(/NEXTAUTH_URL|NEXT_PUBLIC_APP_URL|baseUrl/);
    expect(source).not.toMatch(/\/api\/invoices/);
  });
});
