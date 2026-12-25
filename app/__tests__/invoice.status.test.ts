import { InvoiceStatus } from "@prisma/client";
import { describe, expect, it } from "vitest";

import { isInvoiceOverdue } from "@/lib/invoices";

describe("Invoice utilities", () => {
  it("menandai invoice overdue jika jatuh tempo terlewati dan belum dibayar", () => {
    const now = new Date("2024-11-15T00:00:00.000Z");
    const overdue = isInvoiceOverdue(
      { status: InvoiceStatus.UNPAID, dueAt: new Date("2024-11-10T00:00:00.000Z") },
      now,
    );

    expect(overdue).toBe(true);

    const paid = isInvoiceOverdue(
      { status: InvoiceStatus.PAID, dueAt: new Date("2024-11-10T00:00:00.000Z") },
      now,
    );

    expect(paid).toBe(false);
  });
});
