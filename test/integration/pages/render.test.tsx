// @vitest-environment jsdom
// PAGE-INT-01: every page renders for a workspace full of data, an empty one
// and a member who may only read, in both languages.
import "./mocks";

import { cleanup } from "@testing-library/react";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import { clearRateLimiters } from "@/lib/rate-limit";
import { seedDemo } from "@/prisma/demo";

import { createMember, createUserWithWorkspace, db, signInAs, uid, type TestUser } from "../db/harness/fixtures";
import { expectTranslated, openPage, serveRequests } from "./harness";

let owner: TestUser, viewer: TestUser, stranger: TestUser, workspaceId: string;
let ids: Record<"invoice" | "draft" | "client" | "quote" | "recurring" | "template" | "expense", string>;

beforeAll(async () => {
  const email = `pages+${uid()}@example.com`;
  await seedDemo(db, { email, password: "demo-invosmart" });
  const user = await db.user.findUniqueOrThrow({ where: { email } });
  owner = user;
  const organizationId = (workspaceId = user.activeOrganizationId!);
  viewer = await createMember(organizationId, "VIEWER");
  stranger = (await createUserWithWorkspace()).user;
  const scope = { where: { organizationId }, select: { id: true } };
  ids = {
    invoice: (await db.invoice.findFirstOrThrow({ where: { organizationId, status: "PAID", payments: { some: { receipts: { some: {} } } } }, select: { id: true } })).id,
    draft: (await db.invoice.findFirstOrThrow({ where: { organizationId, status: "DRAFT" }, select: { id: true } })).id,
    client: (await db.client.findFirstOrThrow(scope)).id,
    quote: (await db.quote.findFirstOrThrow(scope)).id,
    recurring: (await db.recurringInvoice.findFirstOrThrow(scope)).id,
    template: (await db.invoiceTemplate.findFirstOrThrow(scope)).id,
    expense: (await db.expense.findFirstOrThrow(scope)).id,
  };
}, 60_000);

beforeEach(() => {
  clearRateLimiters();
  serveRequests();
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const OPEN = ["/app/dashboard", "/app/invoices", "/app/invoices?status=OVERDUE&q=kopi&sort=total&dir=asc", "/app/invoices/recurring", "/app/invoices/templates", "/app/clients", "/app/quotes", "/app/expenses", "/app/expenses/categories", "/app/receipts", "/app/reminders", "/app/reports", "/app/reports?report=revenue", "/app/reports?report=tax", "/app/reports?report=cash-flow", "/app/reports?report=profit", "/app/insight", "/app/assistant", "/app/notifications", "/app/workspaces", "/app/profile", "/app/help", "/app/settings/workspace", "/app/settings/branding", "/app/settings/language", "/app/settings/theme"];
const FORMS = ["/app/invoices/new", "/app/invoices/import", "/app/invoices/recurring/new", "/app/invoices/templates/new", "/app/clients/new", "/app/clients/import", "/app/quotes/new", "/app/expenses/new", "/app/receipts/scan", "/app/ai-invoice", "/app/settings/api", "/app/settings/webhooks"];
const records = () => [`/app/invoices/${ids.invoice}`, `/app/clients/${ids.client}`, `/app/quotes/${ids.quote}`, `/app/invoices/recurring/${ids.recurring}`, `/app/workspaces/${workspaceId}`];
const editors = () => [`/app/invoices/${ids.draft}/edit`, `/app/clients/${ids.client}/edit`, `/app/quotes/${ids.quote}/edit`, `/app/invoices/recurring/${ids.recurring}/edit`, `/app/invoices/templates/${ids.template}`, `/app/expenses/${ids.expense}/edit`];

const check = async (path: string, locale: "en" | "id" = "en") => {
  const { container } = await openPage(path, { locale });
  expect(container.querySelector("h1")?.textContent, path).toBeTruthy();
  expectTranslated(container, path);
  cleanup();
  clearRateLimiters();
  return container;
};
const digestOf = async (path: string) => {
  try {
    await openPage(path);
    return "rendered";
  } catch (error) {
    return String((error as { digest?: string }).digest ?? error);
  }
};

describe("PAGE-INT-01 every page of a workspace with a year of data", () => {
  it.each(["en", "id"] as const)("renders for the owner (%s)", async (locale) => {
    signInAs(owner);
    for (const path of [...OPEN, ...FORMS, ...records(), ...editors()]) await check(path, locale);
  }, 90_000);

  it("renders for someone who may only read, without the forms", async () => {
    signInAs(viewer);
    for (const path of [...OPEN, ...records()]) await check(path);
  }, 60_000);

  it("renders when there is nothing yet", async () => {
    signInAs(stranger);
    for (const path of [...OPEN, ...FORMS]) await check(path);
  }, 60_000);

  it("does not show another workspace's records", async () => {
    signInAs(stranger);
    for (const path of [...records(), ...editors()]) expect(await digestOf(path), path).toMatch(/404|NEXT_REDIRECT/);
  }, 60_000);

  it("sends a visitor to the sign-in page", async () => {
    signInAs(null);
    for (const path of [...OPEN, ...FORMS, ...records()]) expect(await digestOf(path), path).toContain("/auth/login");
  }, 60_000);
});
