// F16 Audit logs: AUD-01, AUD-02. The API answers for one workspace and needs
// its OWNER or ADMIN; the page is for platform administrators and lists every
// workspace. Entries are written after the response, so reads poll.
import { expect, test, type Api } from "../../fixtures";
import type { InvoiceRecord, LoggedInUser } from "../../support/api-factories";
import { openSettled } from "../../support/ui";

const covers = (...routes: string[]) => routes.map((description) => ({ type: "covers", description }));

const LOGS_API = "/api/admin/audit-logs";
const LOGS_PAGE = "/app/admin/audit-logs";

type AuditRow = {
  id: string;
  tenantId: string | null;
  userId: string | null;
  action: string;
  entity: string;
  entityId: string | null;
  createdAt: string;
  user: { id: string; email: string; name: string | null } | null;
};
type AuditPage = { logs: AuditRow[]; total: number; limit: number; skip: number };

async function auditLogs(api: Api, query: Record<string, string> = {}): Promise<AuditPage> {
  const response = await api.get(`${LOGS_API}?${new URLSearchParams(query)}`);
  expect(response.status(), `GET ${LOGS_API}?${new URLSearchParams(query)}`).toBe(200);
  return (await response.json()) as AuditPage;
}

/** Actions logged for one entity id (newest first), polled until `expected` are all present. */
async function waitForActions(api: Api, entity: string, entityId: string, expected: string[]): Promise<AuditRow[]> {
  let rows: AuditRow[] = [];
  await expect
    .poll(
      async () => {
        rows = (await auditLogs(api, { entity })).logs.filter((row) => row.entityId === entityId);
        return rows.map((row) => row.action).sort();
      },
      { message: `audit actions for ${entity} ${entityId}` },
    )
    .toEqual([...expected].sort());
  return rows;
}

/** Create, edit and delete one draft, waiting for each audit row before the next step. */
async function invoiceLifecycle(api: Api, factory: { createInvoice: () => Promise<InvoiceRecord> }) {
  const invoice = await factory.createInvoice();
  await waitForActions(api, "Invoice", invoice.id, ["INVOICE_CREATE"]);
  const { id, client, items, issuedAt, dueAt } = invoice;
  expect((await api.put(`/api/invoices/${id}`, { data: { id, client, items, issuedAt, dueAt, notes: "Edited" } })).status()).toBe(200);
  await waitForActions(api, "Invoice", id, ["INVOICE_CREATE", "INVOICE_UPDATE"]);
  expect((await api.delete(`/api/invoices/${encodeURIComponent(invoice.id)}`)).status()).toBe(204);
  const rows = await waitForActions(api, "Invoice", invoice.id, ["INVOICE_CREATE", "INVOICE_UPDATE", "INVOICE_DELETE"]);
  return { invoiceId: invoice.id, rows };
}

const isNewestFirst = (rows: Array<{ createdAt: string }>) =>
  rows.every((row, index) => index === 0 || Date.parse(rows[index - 1].createdAt) >= Date.parse(row.createdAt));

function expectOwnRows(rows: AuditRow[], user: LoggedInUser) {
  for (const row of rows) {
    expect(row).toMatchObject({ tenantId: user.workspace.organizationId, userId: user.id, entity: "Invoice" });
    expect(row.user?.email).toBe(user.email);
  }
}

test.describe("audit logs", () => {
  test(
    "AUD-01 creating, editing and deleting an invoice is recorded with person and workspace, newest first in the API and on the page",
    { annotation: covers(LOGS_API, LOGS_PAGE, "/api/invoices", "/api/invoices/[id]") },
    async ({ newApiUser, persona }) => {
      const { user, api, factory } = await newApiUser("aud01");
      const { invoiceId, rows } = await invoiceLifecycle(api, factory);

      expect(rows.map((row) => row.action)).toEqual(["INVOICE_DELETE", "INVOICE_UPDATE", "INVOICE_CREATE"]);
      expectOwnRows(rows, user);

      const listing = await auditLogs(api);
      expect(isNewestFirst(listing.logs), "API listing is createdAt desc").toBe(true);
      expect(listing.logs.every((row) => row.tenantId === user.workspace.organizationId), "only this workspace's rows").toBe(true);

      const { page } = await persona("platformAdmin");
      await openSettled(page, LOGS_PAGE);
      await page.getByRole("searchbox", { name: "Search action, email or ID" }).fill(invoiceId);
      await expect(page).toHaveURL((url) => url.searchParams.get("q") === invoiceId);
      const table = page.getByRole("region", { name: "Audit log" });
      await expect(table.getByRole("row")).toHaveCount(4);
      const entry = (index: number) => table.getByRole("row").nth(index);
      await expect(entry(1)).toContainText("INVOICE_DELETE");
      await expect(entry(2)).toContainText("INVOICE_UPDATE");
      await expect(entry(3)).toContainText("INVOICE_CREATE");
      for (const index of [1, 2, 3]) await expect(entry(index)).toContainText(user.email);
    },
  );

  test(
    "AUD-02 filters narrow the list, and nobody reads another workspace through them",
    { annotation: covers(LOGS_API, LOGS_PAGE, "/api/clients") },
    async ({ newApiUser, persona }) => {
      const { user, api, factory } = await newApiUser("aud02");
      const { invoiceId } = await invoiceLifecycle(api, factory);
      const client = await factory.createClient();
      await waitForActions(api, "Client", client.id, ["CLIENT_CREATE"]);

      const byAction = await auditLogs(api, { action: "INVOICE_UPDATE" });
      expect(byAction.logs.map((row) => [row.action, row.entityId])).toEqual([["INVOICE_UPDATE", invoiceId]]);
      expect(byAction.total).toBe(1);

      const invoices = await auditLogs(api, { entity: "Invoice" });
      expect(invoices.total).toBe(3);
      expect(invoices.logs.every((row) => row.entity === "Invoice")).toBe(true);
      expect((await auditLogs(api, { entity: "invoice" })).total, "entity filter is case sensitive").toBe(0);
      expect((await auditLogs(api, { entity: "Invoice", userId: user.id })).total).toBe(3);
      expect((await auditLogs(api, { userId: "someone-else" })).total).toBe(0);

      const future = new Date(Date.now() + 86_400_000).toISOString();
      expect((await auditLogs(api, { fromDate: future })).total).toBe(0);
      expect((await auditLogs(api, { entity: "Invoice", toDate: future })).total).toBe(3);

      const limited = await auditLogs(api, { entity: "Invoice", limit: "1" });
      expect(limited).toMatchObject({ total: 3, limit: 1, skip: 0 });
      expect(limited.logs.map((row) => row.action)).toEqual(["INVOICE_DELETE"]);
      expect((await auditLogs(api, { entity: "Invoice", limit: "1", skip: "1" })).logs[0].action).toBe("INVOICE_UPDATE");

      // Own workspace id is accepted, any other is refused.
      expect((await auditLogs(api, { tenantId: user.workspace.organizationId, entity: "Invoice" })).total).toBe(3);
      const other = await newApiUser("aud02-other");
      expect((await api.get(`${LOGS_API}?tenantId=${encodeURIComponent(other.user.workspace.organizationId)}`)).status()).toBe(403);
      expect((await auditLogs(other.api, { entity: "Invoice" })).logs.some((row) => row.entityId === invoiceId)).toBe(false);
      expect((await (await persona("viewer")).api.get(LOGS_API)).status(), "VIEWER").toBe(403);

      const { page } = await persona("platformAdmin");
      await openSettled(page, `${LOGS_PAGE}?${new URLSearchParams({ q: user.workspace.organizationId })}`);
      const table = page.getByRole("region", { name: "Audit log" });
      await expect(table.getByRole("row").filter({ hasText: invoiceId })).toHaveCount(3);
      await page.getByLabel("Record").selectOption("Client");
      await expect(table.getByRole("row").filter({ hasText: invoiceId })).toHaveCount(0);
      await expect(table.getByRole("row").filter({ hasText: client.id })).toContainText("CLIENT_CREATE");
      await page.getByLabel("From", { exact: true }).fill("2100-01-01");
      await expect(page.getByText("Nothing matches")).toBeVisible();
    },
  );
});
