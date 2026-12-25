import { describe, expect, it } from "vitest";

import { paperOf } from "@/components/layout/paper";

describe("paperOf", () => {
  it.each([
    ["original", ["/app/invoices/new", "/app/quotes/1/edit", "/app/clients/import", "/app/receipts/scan", "/app/expenses/new", "/app/invoices/templates/1", "/app/settings/theme", "/app/profile", "/app/assistant"]],
    ["copy", ["/app/dashboard", "/app/invoices", "/app/invoices/1", "/app/quotes/1", "/app/clients/1", "/app/receipts", "/app/reminders", "/app/notifications", "/app/invoices/templates"]],
    ["books", ["/app/reports", "/app/insight", "/app/expenses", "/app/expenses/categories"]],
    ["office", ["/app/admin", "/app/admin/uptime", "/devtools/perf"]],
  ] as const)("gives %s", (paper, paths) => {
    for (const path of paths) expect(paperOf(path), path).toBe(paper);
  });
});
