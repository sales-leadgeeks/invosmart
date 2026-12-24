import { PDFDocument } from "pdf-lib";
import { describe, expect, it, vi } from "vitest";

vi.mock("@/lib/net/safe-request", () => ({ safeRequest: vi.fn().mockRejectedValue(new Error("no network")) }));

import { calculateInvoice, type LineInput, type TaxRef } from "@/lib/invoices/calculate";
import { safeRequest } from "@/lib/net/safe-request";
import { pdfResponse, renderInvoicePdf, type InvoiceDocument } from "@/lib/invoices/pdf";

import { extractPdfText, pdfContent } from "../../test/helpers/pdf-text";

const PPN: TaxRef = { name: "PPN", rateBps: 1_100 };

const invoice = ({ items = [{ name: "Desain", qty: 2, price: 1_050 }], currency = "USD", ...overrides }: Partial<Omit<InvoiceDocument, "items">> & { items?: LineInput[] } = {}) => {
  const amounts = calculateInvoice({ items, taxes: [PPN] });
  return {
    id: "i1",
    number: "INV-202612-001",
    client: "PT Maju Jaya",
    items,
    currency,
    ...amounts,
    taxInclusive: false,
    status: "SENT",
    issuedAt: new Date("2026-12-24T00:00:00Z"),
    dueAt: new Date("2026-12-31T16:59:59Z"),
    notes: null,
    organization: {
      name: "Studio Satu",
      address: "Jl. Sudirman 1\nJakarta",
      email: "halo@studio.test",
      phone: null,
      taxId: "01.234.567.8-901.000",
      timeZone: "Asia/Jakarta",
      documentLocale: "en",
      logoUrl: "https://example.com/logo.png",
      primaryColor: "#0ea5e9",
      fontFamily: "serif",
    },
    client_rel: null,
    user: { name: "Member", email: "member@studio.test", logoUrl: null, primaryColor: null, fontFamily: null, themePrimary: null, useThemeForPdf: false },
    ...overrides,
  } as unknown as InvoiceDocument;
};

const textOf = async (document: InvoiceDocument) => extractPdfText(await renderInvoicePdf(document));

describe("logo", () => {
  /** The first bytes of a PNG that claims these dimensions; there is no picture behind them. */
  const png = (width: number, height: number) => {
    const bytes = new Uint8Array(Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=", "base64"));
    new DataView(bytes.buffer).setUint32(16, width);
    new DataView(bytes.buffer).setUint32(20, height);
    return bytes;
  };
  const embed = vi.spyOn(PDFDocument.prototype, "embedPng");

  it("is left out when unpacking it would exhaust the server", async () => {
    vi.mocked(safeRequest).mockResolvedValueOnce({ status: 200, headers: {}, body: png(14_000, 14_000) });
    expect((await renderInvoicePdf(invoice())).byteLength).toBeGreaterThan(1_000);
    expect(embed).not.toHaveBeenCalled();

    vi.mocked(safeRequest).mockResolvedValueOnce({ status: 200, headers: {}, body: png(1, 1) });
    await renderInvoicePdf(invoice());
    expect(embed).toHaveBeenCalledOnce();
  });
});

describe("renderInvoicePdf", () => {
  it("prints the workspace as issuer and every amount with cents", async () => {
    const text = await textOf(invoice());
    for (const expected of ["Studio Satu", "Jakarta", "NPWP", "PT Maju Jaya", "INV-202612-001", "$10.50", "$21.00", "PPN 11%", "$2.31", "$23.31", "31 Dec 2026"]) {
      if (expected === "NPWP") expect(text).toContain("Tax ID: 01.234.567.8-901.000");
      else expect(text).toContain(expected);
    }
    expect(text).not.toContain("Member");
  });

  it.each([
    ["IDR", "Rp 1.050"],
    ["EUR", "10,50 €"],
    ["JPY", "¥1,050"],
    ["CHF", "CHF 10.50"],
  ])("prints %s amounts in that currency only", async (currency, expected) => {
    const text = await textOf(invoice({ currency }));
    expect(text).toContain(expected);
    if (currency !== "IDR") expect(text).not.toMatch(/Rp/);
  });

  it("says how to pay while there is something to pay", async () => {
    const organization = { ...invoice().organization!, paymentInstructions: "BCA 1234567890\na.n. Studio Satu" };
    const paid = { status: "PAID", paid: 2_331, credited: 0 } as const;
    for (const status of ["SENT", "OVERDUE", "DRAFT"] as const) {
      const text = await textOf(invoice({ organization, status, paid: 0, credited: 0 }));
      expect(text).toContain("How to pay");
      expect(text).toContain("BCA 1234567890");
    }
    expect(await textOf(invoice({ organization, ...paid }))).not.toContain("BCA");
    expect(await textOf(invoice())).not.toContain("How to pay");
  });

  it("uses the client's language when it has one", async () => {
    const text = await textOf(invoice({ client_rel: { documentLocale: "id", company: null, address: null, email: "a@b.test", taxId: null } as never }));
    expect(text).toContain("Jatuh tempo");
    expect(text).toContain("Ditagihkan kepada");
    expect(text).toContain("31 Des 2026");
  });

  it("continues long invoices on new pages with the table header repeated", async () => {
    const items = Array.from({ length: 80 }, (_, index) => ({ name: `Item nomor ${index + 1}`, qty: 1, price: 100 }));
    const text = await textOf(invoice({ items }));
    expect(text).toContain("Item nomor 80");
    expect(text.match(/Description/g)!.length).toBeGreaterThan(2);
    expect(text).toMatch(/Page 3 of 3/);
  });

  it("wraps long names and survives characters the PDF fonts lack", async () => {
    const text = await textOf(
      invoice({ items: [{ name: `Konsultasi 你好 😀 café ${"sangat-panjang-".repeat(20)}`, qty: 1, price: 5 }], notes: "Baris satu\nBaris dua\tdan tab" }),
    );
    expect(text).toContain("café");
    expect(text).toContain("Konsultasi ??");
    expect(text).toContain("Baris dua dan tab");
  });

  it("uses the workspace color, else the member's brand or synced theme color", async () => {
    const fills = async (document: InvoiceDocument) => pdfContent(await renderInvoicePdf(document)).join("\n");
    const fill = (hex: string) => [1, 3, 5].map((at) => parseInt(hex.slice(at, at + 2), 16) / 255).join(" ");
    const member = { name: "Member", email: "m@studio.test", logoUrl: null, primaryColor: "#ff8800", fontFamily: null, themePrimary: "#112233" };
    const unbranded = { ...invoice().organization!, primaryColor: null, logoUrl: null };

    expect(await fills(invoice())).toContain(fill("#0ea5e9"));
    expect(await fills(invoice({ organization: unbranded, user: { ...member, useThemeForPdf: false } as never }))).toContain(fill("#ff8800"));
    const synced = await fills(invoice({ organization: unbranded, user: { ...member, useThemeForPdf: true } as never }));
    expect(synced).toContain(fill("#112233"));
    expect(synced).not.toContain(fill("#ff8800"));
  });

  it("shows line and invoice discounts", async () => {
    const items: LineInput[] = [{ name: "A", qty: 1, price: 10_000, discount: { type: "PERCENT", value: 1_000 } }];
    const amounts = calculateInvoice({ items, taxes: [], discount: { type: "AMOUNT", value: 500 } });
    const text = await textOf(invoice({ items, ...amounts, taxes: [] as never }));
    expect(text).toContain("10%");
    expect(text).toContain("-$5.00");
    expect(text).toContain("$85.00");
  });
});

describe("pdfResponse", () => {
  it("keeps header-breaking characters out of the file name and out of caches", () => {
    const response = pdfResponse(new Uint8Array([1]), 'invoice-INV/1"\r\nX: y.pdf');
    expect(response.headers.get("content-disposition")).toBe('inline; filename="invoice-INV-1-X-y.pdf"');
    expect(response.headers.get("cache-control")).toBe("private, no-store");
  });
});
