import { Buffer } from "node:buffer";

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { generateInvoicePDF } from "@/lib/pdf-generator";

import { extractPdfText } from "../../test/helpers/pdf-text";

type InvoiceRecord = Parameters<typeof generateInvoicePDF>[0];
type UserRecord = Parameters<typeof generateInvoicePDF>[1];

const createInvoice = (): InvoiceRecord => ({
  ...( { id: "inv-001" } as unknown as Record<string, unknown> ),
  number: "INV-2024-001",
  client: "PT Kreatif Maju",
  items: [
    { name: "UI/UX Design", qty: 1, price: 4_500_000 },
    { name: "Development", qty: 2, price: 3_250_000 },
  ] as unknown as InvoiceRecord["items"],
  subtotal: 11_000_000,
  tax: 1_100_000,
  total: 12_100_000,
  currency: "IDR",
  status: "SENT",
  issuedAt: new Date("2024-10-01T00:00:00.000Z"),
  dueAt: new Date("2024-10-15T00:00:00.000Z"),
  paidAt: null,
  notes: null,
  userId: "user-123",
  createdAt: new Date("2024-10-01T00:00:00.000Z"),
  updatedAt: new Date("2024-10-01T00:00:00.000Z"),
});

const createUser = (): UserRecord => ({
  email: "studio@invosmart.dev",
  name: "Studio InvoSmart",
  logoUrl: null,
  primaryColor: "#0ea5e9",
  fontFamily: "serif",
  themePrimary: "#6366f1",
  themeAccent: "#22d3ee",
  useThemeForPdf: false,
});

describe("generateInvoicePDF", () => {
  beforeEach(() => {
    vi.spyOn(global, "fetch").mockRejectedValue(new Error("network disabled"));
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("menghasilkan PDF valid dengan ukuran wajar", async () => {
    const pdfBytes = await generateInvoicePDF(createInvoice(), createUser());

    expect(pdfBytes).toBeInstanceOf(Uint8Array);
    const prefix = Buffer.from(pdfBytes).toString("utf8", 0, 4);
    expect(prefix).toBe("%PDF");
    expect(pdfBytes.byteLength).toBeLessThan(1_000_000);
  });

  it.each([
    ["IDR", "Rp 12.100.000"],
    ["USD", "$12,100,000.00"],
    ["EUR", "12.100.000,00 €"],
    ["JPY", "¥12,100,000"],
    ["CHF", "CHF 12,100,000.00"],
  ])("prints every amount of a %s invoice in that currency", async (currency, total) => {
    const text = extractPdfText(await generateInvoicePDF({ ...createInvoice(), currency }, createUser()));

    expect(text).toContain(total);
    if (currency !== "IDR") expect(text).not.toContain("Rp");
  });
});
