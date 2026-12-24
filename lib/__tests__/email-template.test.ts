import { describe, expect, it } from "vitest";

import { buildInvoiceEmail, type InvoiceEmailInput } from "@/lib/email/invoice-email";
import { renderEmail } from "@/lib/email/template";

const base = { lang: "en", preview: "p", heading: "h", footer: "f" };

const invoice: InvoiceEmailInput = {
  kind: "invoice",
  locale: "en",
  invoiceNumber: "INV-202612-001",
  clientName: "PT Maju",
  issuerName: "Studio Satu",
  timeZone: "Asia/Jakarta",
  items: [{ name: "Design", qty: 2, price: 500_000 }],
  subtotal: 1_000_000,
  discount: 0,
  taxes: [{ name: "PPN", rateBps: 1_100, base: 1_000_000, amount: 110_000 }],
  taxInclusive: false,
  total: 1_110_000,
  currency: "IDR",
  dueAt: new Date("2026-12-31T00:00:00Z"),
  notes: "Thanks",
  viewUrl: "https://app.example.test/share/i1?token=t",
  paymentUrl: "https://app.example.test/share/i1?token=t&action=pay",
};

describe("renderEmail", () => {
  it("escapes user data in every block and in link attributes", () => {
    const evil = `<img src=x onerror="alert(1)">'&`;
    const { html, text } = renderEmail({
      ...base,
      preview: evil,
      heading: evil,
      footer: evil,
      blocks: [
        { kind: "text", text: [evil, { strong: evil }] },
        { kind: "button", label: evil, url: `https://example.test/?q="><script>` },
        { kind: "code", code: evil },
        { kind: "note", label: evil, text: evil },
        { kind: "table", columns: [{ label: evil }], rows: [[evil]] },
        { kind: "summary", rows: [{ label: evil, value: evil }] },
      ],
    });
    expect(html).not.toContain("<img");
    expect(html).not.toContain("<script");
    expect(html).toContain("&lt;img src=x onerror=&quot;alert(1)&quot;&gt;&#39;&amp;");
    expect(text).toContain(evil);
  });

  it("refuses links that are not http(s)", () => {
    expect(() => renderEmail({ ...base, blocks: [{ kind: "button", label: "x", url: "javascript:alert(1)" }] })).toThrow(
      /Unsupported email link protocol/,
    );
  });
});

describe("buildInvoiceEmail", () => {
  it("renders amounts, dates and both links in HTML and plain text", () => {
    const email = buildInvoiceEmail(invoice);
    expect(email.subject).toBe("Invoice #INV-202612-001 from Studio Satu");
    for (const body of [email.html, email.text]) {
      expect(body).toContain("Design");
      expect(body).toMatch(/Rp\s?1\.110\.000/);
      expect(body).toContain("PPN 11%");
      expect(body).toMatch(/Rp\s?110\.000/);
      expect(body).toContain("31 December 2026");
      expect(body).toContain("Thanks");
    }
    expect(email.text).toContain(`Pay invoice: ${invoice.paymentUrl}`);
    expect(email.html).toContain(`href="${invoice.paymentUrl.replace("&", "&amp;")}"`);
  });

  it("uses the reminder wording and the requested language", () => {
    const email = buildInvoiceEmail({ ...invoice, kind: "reminder", locale: "id" });
    expect(email.subject).toBe("Pengingat invoice #INV-202612-001 dari Studio Satu");
    expect(email.html).toContain('<html lang="id">');
    expect(email.text).toContain("31 Desember 2026");
    expect(email.text).not.toMatch(/email\.|invoices\./);
  });
});
