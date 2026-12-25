// @vitest-environment jsdom
// PAGE-INT-02..: the forms and buttons of the pages, from the click to the
// database. Playwright covers how it looks and the main journeys; this covers
// each action, its request and what the reader is told.
import "./mocks";

import { cleanup, fireEvent, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { sharedPageLimit } from "@/components/share/PageLimit";
import { codeAt, fromBase32, stepAt } from "@/lib/auth/totp";
import { portalLink } from "@/lib/clients/portal";
import { hash } from "@/lib/hash";
import { createTranslator } from "@/lib/i18n/core";
import { createInvoiceShareToken } from "@/lib/invoice-delivery";
import { recordPayment } from "@/lib/invoices/ledger";
import { createInvoice } from "@/lib/invoices/service";
import { formatMoney } from "@/lib/money";
import { createQuote, markQuoteSent } from "@/lib/quotes/service";
import { quotePath } from "@/lib/quotes/share";
import { clearRateLimiters } from "@/lib/rate-limit";
import { createInvitation } from "@/lib/team/members";
import { createReceipt } from "@/lib/receipts/service";

import { createMember, createUserWithWorkspace, db, resetStub, signInAs, stubRequests, uid } from "../db/harness/fixtures";
import { openPage, person, router, serveRequests } from "./harness";

const t = createTranslator("en");
const { press, fill, tick, sees } = person;
let requests: ReturnType<typeof serveRequests>;

beforeEach(async () => {
  clearRateLimiters();
  vi.clearAllMocks();
  requests = serveRequests();
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

/** Opens a page in place of the one before, as after a reload. */
const visit = async (path: string) => {
  cleanup();
  clearRateLimiters();
  return openPage(path);
};

const workspace = async () => {
  const { user, organization } = await createUserWithWorkspace();
  const organizationId = organization.id;
  const actor = { userId: user.id, organizationId, source: "app" };
  const client = await db.client.create({ data: { organizationId, userId: user.id, name: "Kopi Tiga", email: `kopi+${uid()}@client.test`, currency: "IDR" } });
  signInAs(user);
  return { user, organizationId, actor, client };
};
const content = (client: { id: string; name: string }) => ({ client: client.name, clientId: client.id, currency: "IDR", items: [{ name: "Design", qty: 2, price: 500_000 }], taxes: [] });

describe("PAGE-INT-02 an invoice", () => {
  const open = async () => {
    const shared = await workspace();
    const invoice = await createInvoice(db, shared.actor, { ...content(shared.client), dueAt: null });
    const read = () => db.invoice.findUnique({ where: { id: invoice.id } });
    return { ...shared, invoice, read, path: `/app/invoices/${invoice.id}` };
  };

  it("is issued, paid in part, credited and paid in full", async () => {
    const { read, path } = await open();
    await visit(path);
    await press(t("invoices.actions.markSent"));
    await press(t("invoices.actions.markSent"));
    await sees(t("invoices.actions.statusUpdated"));
    expect(await read()).toMatchObject({ status: "SENT" });

    await visit(path);
    await press(t("invoices.actions.recordPayment"));
    fill(t("payments.amount"), "2.000.000");
    await press(t("invoices.actions.recordPayment"));
    await sees(t("payments.amountTooHigh", { amount: formatMoney(1_000_000, "IDR") }).replaceAll("\u00a0", " "));
    fill(t("payments.amount"), "400000");
    fill(t("payments.note"), "First half");
    await press(t("invoices.actions.recordPayment"));
    await waitFor(async () => expect(await read()).toMatchObject({ paid: 400_000, status: "SENT" }));

    await visit(path);
    await press(t("invoices.actions.more"));
    await press(t("invoices.actions.createCreditNote"));
    fill(t("payments.amount"), "100000");
    fill(t("invoices.reason"), "Discount");
    await press(t("invoices.actions.createCreditNote"));
    await waitFor(async () => expect(await read()).toMatchObject({ credited: 100_000 }));

    // The rest is suggested.
    await visit(path);
    await press(t("invoices.actions.recordPayment"));
    await press(t("invoices.actions.recordPayment"));
    await waitFor(async () => expect(await read()).toMatchObject({ paid: 900_000, status: "PAID" }));
  });

  it("is voided with a reason, and not deleted", async () => {
    const { actor, client } = await workspace();
    const invoice = await createInvoice(db, actor, { ...content(client), dueAt: null, status: "SENT" });
    await visit(`/app/invoices/${invoice.id}`);
    await press(t("invoices.actions.more"));
    expect(screen.queryByRole("button", { name: t("common.delete") })).toBeNull();
    await press(t("invoices.actions.void"));
    fill(t("invoices.reason"), "Wrong client");
    await press(t("invoices.actions.void"));
    await waitFor(async () => expect(await db.invoice.findUnique({ where: { id: invoice.id } })).toMatchObject({ status: "VOID", voidReason: "Wrong client" }));
  });

  it("is copied, kept as a template, emailed and deleted", async () => {
    const { organizationId, client, read, path } = await open();
    await resetStub();
    await visit(path);
    await press(t("invoices.actions.more"));
    await press(t("invoices.actions.duplicate"));
    await waitFor(() => expect(router.push).toHaveBeenCalledWith(expect.stringMatching(/^\/app\/invoices\/.+\/edit$/)));

    await press(t("invoices.actions.more"));
    await press(t("invoices.actions.saveTemplate"));
    fill(t("invoices.actions.templateName"), "Monthly");
    await press(t("common.save"));
    await waitFor(async () => expect(await db.invoiceTemplate.count({ where: { organizationId, name: "Monthly" } })).toBe(1));

    await visit(path);
    await press(t("invoices.actions.sendEmail"));
    await press(t("invoices.send.submit"));
    await sees(t("invoices.send.sent"));
    expect((await stubRequests()).filter((entry) => entry.path === "/resend/emails").map(({ json }) => json!.to)).toEqual([client.email]);

    const copy = await db.invoice.findFirstOrThrow({ where: { organizationId, status: "DRAFT" } });
    await visit(`/app/invoices/${copy.id}`);
    await press(t("invoices.actions.more"));
    await press(t("common.delete"));
    await press(t("common.delete"));
    await waitFor(() => expect(router.push).toHaveBeenLastCalledWith("/app/invoices"));
    expect(await db.invoice.count({ where: { id: copy.id } })).toBe(0);
    expect(await read()).not.toBeNull();
  });

  it("tells the reader what went wrong, and changes nothing", async () => {
    const { invoice, path } = await open();
    await visit(path);
    // Someone else deleted it meanwhile.
    await db.invoice.delete({ where: { id: invoice.id } });
    await press(t("invoices.actions.markSent"));
    await press(t("invoices.actions.markSent"));
    await sees(t("errors.INVOICE_NOT_FOUND"));
    expect(requests.at(-1)).toMatchObject({ method: "PATCH", status: 404 });
    expect(router.refresh).not.toHaveBeenCalled();
  });
});

describe("PAGE-INT-03 a quote", () => {
  it("is sent by hand, accepted, turned into an invoice; another is declined and deleted", async () => {
    const { actor, organizationId, client } = await workspace();
    const quoteOf = () => createQuote(db, actor, { ...content(client), issuedOn: "2026-01-01", validUntil: null });
    const read = (id: string) => db.quote.findUnique({ where: { id } });
    const first = await quoteOf();
    await visit(`/app/quotes/${first.id}`);
    await press(t("invoices.actions.markSent"));
    await press(t("invoices.actions.markSent"));
    await waitFor(async () => expect(await read(first.id)).toMatchObject({ status: "SENT" }));
    await visit(`/app/quotes/${first.id}`);
    await press(t("invoices.actions.more"));
    await press(t("quotes.markAccepted"));
    await press(t("quotes.markAccepted"));
    await waitFor(async () => expect(await read(first.id)).toMatchObject({ status: "ACCEPTED" }));
    await visit(`/app/quotes/${first.id}`);
    await press(t("quotes.convert"));
    await waitFor(() => expect(router.push).toHaveBeenCalledWith(expect.stringMatching(/^\/app\/invoices\//)));
    expect(await db.invoice.count({ where: { organizationId, total: 1_000_000 } })).toBe(1);

    const second = await quoteOf();
    await db.quote.update({ where: { id: second.id }, data: { status: "SENT", sentAt: new Date() } });
    await visit(`/app/quotes/${second.id}`);
    await press(t("invoices.actions.more"));
    await press(t("quotes.markDeclined"));
    await press(t("quotes.markDeclined"));
    await waitFor(async () => expect(await read(second.id)).toMatchObject({ status: "DECLINED" }));
    await visit(`/app/quotes/${second.id}`);
    await press(t("invoices.actions.more"));
    await press(t("common.delete"));
    await press(t("common.delete"));
    await waitFor(async () => expect(await read(second.id)).toBeNull());
  });
});

describe("PAGE-INT-04 settings", () => {
  it("taxes: adds one, checks the rate, changes the default and archives it", async () => {
    const { organizationId } = await workspace();
    const rates = () => db.taxRate.findMany({ where: { organizationId, archivedAt: null }, select: { name: true, rateBps: true, isDefault: true } });
    await visit("/app/settings/workspace");
    fill(t("tax.name"), "PPh 23");
    fill(t("tax.rate"), "two");
    await press(t("tax.add"));
    await sees(t("tax.invalidRate"));
    fill(t("tax.rate"), "2,5");
    await press(t("tax.add"));
    await waitFor(async () => expect(await rates()).toContainEqual({ name: "PPh 23", rateBps: 250, isDefault: true }));
    await visit("/app/settings/workspace");
    tick(t("tax.defaultBadge"));
    await waitFor(async () => expect((await rates()).filter(({ isDefault }) => !isDefault)).toHaveLength(1));
    tick(t("tax.inclusive"));
    await waitFor(async () => expect(await db.organization.findUnique({ where: { id: organizationId } })).toMatchObject({ taxInclusive: true }));
    const before = (await rates()).length;
    await visit("/app/settings/workspace");
    await press(t("tax.archive"));
    await press(t("tax.archive"));
    await waitFor(async () => expect(await rates()).toHaveLength(before - 1));
  });

  it("expense categories: adds, renames and deletes one", async () => {
    const { organizationId } = await workspace();
    const own = async () => (await db.expenseCategory.findMany({ where: { organizationId, name: { not: null } } })).map(({ name }) => name);
    await visit("/app/expenses/categories");
    await press(t("expenses.categoryPage.add"));
    fill(t("expenses.category"), "Beans");
    await press(t("common.save"));
    await waitFor(async () => expect(await own()).toEqual(["Beans"]));
    await visit("/app/expenses/categories");
    await press(t("expenses.categoryPage.renameNamed", { name: "Beans" }));
    fill(t("expenses.category"), "Coffee");
    await press(t("common.save"));
    await waitFor(async () => expect(await own()).toEqual(["Coffee"]));
    await visit("/app/expenses/categories");
    await press(t("expenses.categoryPage.deleteNamed", { name: "Coffee" }));
    await press(t("common.delete"));
    await waitFor(async () => expect(await own()).toEqual([]));
  });

  it("reminders: a rule is added, checked, changed and deleted", async () => {
    const { organizationId } = await workspace();
    const rules = () => db.invoiceReminderRule.findMany({ where: { organizationId }, select: { offsetDays: true, channels: true } });
    await visit("/app/reminders");
    await press(t("reminders.addRule"));
    fill(t("reminders.days"), "0");
    await press(t("common.save"));
    await sees(t("reminders.daysInvalid"));
    fill(t("reminders.days"), "7");
    await press(t("common.save"));
    await waitFor(async () => expect(await rules()).toEqual([{ offsetDays: -7, channels: ["EMAIL"] }]));
    await visit("/app/reminders");
    await press(t("reminders.editNamed", { name: t("reminders.daysBefore", { count: 7 }) }));
    fill(t("reminders.when"), "after");
    await press(t("common.save"));
    await waitFor(async () => expect(await rules()).toEqual([{ offsetDays: 7, channels: ["EMAIL"] }]));
    await visit("/app/reminders");
    await press(t("reminders.deleteNamed", { name: t("reminders.daysAfter", { count: 7 }) }));
    await press(t("common.delete"));
    await waitFor(async () => expect(await rules()).toEqual([]));
  });
});

describe("PAGE-INT-05 connections", () => {
  it("webhooks: adds an endpoint, shows the secret once, tests, renews and deletes it", async () => {
    const { organizationId } = await workspace();
    const endpoint = () => db.webhookEndpoint.findFirst({ where: { organizationId } });
    await visit("/app/settings/webhooks");
    await press(t("webhooks.add"));
    fill(t("webhooks.url"), "ftp://hooks.example.com");
    await press(t("common.save"));
    await sees(t("webhooks.urlInvalid"));
    fill(t("webhooks.url"), "https://hooks.example.com/invosmart");
    tick("invoice.paid");
    await press(t("common.save"));
    await sees(t("webhooks.secretTitle"));
    await sees(/^whsec_/);
    expect(await endpoint()).toMatchObject({ url: "https://hooks.example.com/invosmart", enabled: true });

    await visit("/app/settings/webhooks");
    expect(screen.queryByText(/^whsec_/)).toBeNull();
    await press(t("webhooks.sendTest"));
    await sees(t("webhooks.testQueued"));
    await waitFor(() => expect(screen.getAllByText(t("webhooks.statuses.PENDING")).length).toBeGreaterThan(0));
    const secret = (await endpoint())!.secretCiphertext;
    await visit("/app/settings/webhooks");
    await press(t("webhooks.rotate"));
    await press(t("webhooks.rotate"));
    await sees(/^whsec_/);
    expect((await endpoint())!.secretCiphertext).not.toBe(secret);
    await visit("/app/settings/webhooks");
    await press(t("common.delete"));
    await press(t("common.delete"));
    await waitFor(async () => expect(await endpoint()).toBeNull());
  });

  it("API keys: shows a new key once and revokes it", async () => {
    const { organizationId } = await workspace();
    const keys = () => db.apiKey.findMany({ where: { organizationId }, select: { name: true, revokedAt: true } });
    await visit("/app/settings/api");
    await press(t("api.create"));
    fill(t("api.name"), "Accounting");
    await press(t("api.create"));
    const token = (await screen.findByText(/^inv_live_/)).textContent!;
    expect(await keys()).toEqual([{ name: "Accounting", revokedAt: null }]);
    await visit("/app/settings/api");
    expect(document.body.textContent).not.toContain(token);
    await press(t("api.revokeNamed", { name: "Accounting" }));
    await press(t("api.revoke"));
    await waitFor(async () => expect(await keys()).toEqual([{ name: "Accounting", revokedAt: expect.any(Date) }]));
  });
});

describe("PAGE-INT-06 lists and imports", () => {
  it("applies an action to the chosen invoices, and keeps those it could not change", async () => {
    const { actor, organizationId, client } = await workspace();
    for (const status of ["DRAFT", "DRAFT", "SENT"] as const) await createInvoice(db, actor, { ...content(client), dueAt: null, status });
    await visit("/app/invoices");
    tick(t("invoices.bulk.selectAll"));
    await press(t("invoices.bulk.delete"));
    await press(t("invoices.bulk.delete"));
    await waitFor(async () => expect((await db.invoice.findMany({ where: { organizationId } })).map(({ status }) => status)).toEqual(["SENT"]));
  });

  it("imports clients after a check, and says which rows were left out", async () => {
    const { organizationId } = await workspace();
    await visit("/app/clients/import");
    const input = document.querySelector<HTMLInputElement>("input[type=file]")!;
    await waitFor(() => expect(input.disabled).toBe(false));
    fireEvent.change(input, { target: { files: [new File(["name,email\nWarung Sari,sari@client.test\nToko Budi,not-an-address\n"], "clients.csv", { type: "text/csv" })] } });
    await press(t("imports.columns.check"));
    await sees(t("imports.check.outcomes.invalid"));
    await press(t("imports.clients.submit", { count: "1" }));
    await sees(t("imports.done.title"));
    expect((await db.client.findMany({ where: { organizationId, email: "sari@client.test" } })).map(({ name }) => name)).toEqual(["Warung Sari"]);
    expect(await db.client.count({ where: { organizationId } })).toBe(2);
  });

  it("pauses, resumes and deletes a schedule, and deletes a client", async () => {
    const { actor, organizationId, client } = await workspace();
    const schedule = await db.recurringInvoice.create({ data: { organizationId, userId: actor.userId, client: client.name, currency: "IDR", items: [], taxes: [], subtotal: 0, tax: 0, total: 0, unit: "MONTH", interval: 1, startOn: "2099-01-01", nextOn: "2099-01-01" } });
    const path = `/app/invoices/recurring/${schedule.id}`;
    const status = async () => (await db.recurringInvoice.findUnique({ where: { id: schedule.id } }))?.status;
    await visit(path);
    await press(t("recurring.pause"));
    await waitFor(async () => expect(await status()).toBe("PAUSED"));
    await visit(path);
    await press(t("recurring.resume"));
    await waitFor(async () => expect(await status()).toBe("ACTIVE"));
    await visit(path);
    await press(t("common.delete"));
    await press(t("common.delete"));
    await waitFor(async () => expect(await status()).toBeUndefined());

    await visit(`/app/clients/${client.id}`);
    await press(t("common.delete"));
    await press(t("common.delete"));
    await waitFor(async () => expect(await db.client.count({ where: { id: client.id } })).toBe(0));
  });
});

describe("PAGE-INT-07 the account and the workspace", () => {
  const PASSWORD = "correct horse battery";
  const withPassword = async () => {
    const shared = await workspace();
    await db.user.update({ where: { id: shared.user.id }, data: { password: await hash(PASSWORD) } });
    return shared;
  };

  it("turns two-step verification on and off", async () => {
    const { user } = await withPassword();
    const enabledAt = async () => (await db.user.findUniqueOrThrow({ where: { id: user.id } })).twoFactorEnabledAt;
    await visit("/app/profile");
    await press(t("account.twoFactor.setUp"));
    fill(t("account.currentPassword"), "wrong password");
    await press(t("account.twoFactor.continue"));
    await sees(t("errors.WRONG_PASSWORD"));
    fill(t("account.currentPassword"), PASSWORD);
    await press(t("account.twoFactor.continue"));
    await sees(t("account.twoFactor.scanTitle"));
    const secret = document.querySelector("dialog[open] .font-mono")!.textContent!.replaceAll(/\s/g, "");
    fill(t("account.twoFactor.code"), codeAt(fromBase32(secret), stepAt(Date.now())));
    await press(t("account.twoFactor.turnOn"));
    await sees(t("account.twoFactor.codesTitle"));
    await press(t("account.twoFactor.codesSaved"));
    expect(await enabledAt()).not.toBeNull();

    await visit("/app/profile");
    await press(t("account.twoFactor.turnOff"));
    fill(t("account.currentPassword"), PASSWORD);
    await press(t("account.twoFactor.turnOff"));
    await waitFor(async () => expect(await enabledAt()).toBeNull());
  });

  it("hands the workspace over to a member, after the password", async () => {
    const { user, organizationId } = await withPassword();
    const next = await createMember(organizationId, "ADMIN");
    const roleOf = async (userId: string) => (await db.membership.findFirstOrThrow({ where: { organizationId, userId } })).role;
    await visit("/app/settings/workspace");
    await press(t("dataControls.transfer"));
    fill(t("dataControls.password"), PASSWORD);
    await press(t("dataControls.transfer"));
    await waitFor(async () => expect([await roleOf(user.id), await roleOf(next.id)]).toEqual(["ADMIN", "OWNER"]));
  });
});

describe("PAGE-INT-10 joining a server that takes new accounts by invitation", () => {
  it("shows the form to an invited person only, and tells managers whom they can invite", async () => {
    vi.stubEnv("REGISTRATION", "");
    const { user, organizationId } = await workspace();
    vi.stubEnv("ADMIN_USER_IDS", user.id);
    await visit(`/app/workspaces/${organizationId}`);
    expect(screen.queryByText(t("team.existingAccountsOnly"))).toBeNull();
    const { token } = await createInvitation(db, { organizationId, userId: user.id }, { email: `new+${uid()}@invosmart.test`, role: "MEMBER" });

    await workspace();
    const own = await db.membership.findFirstOrThrow({ orderBy: { createdAt: "desc" } });
    await visit(`/app/workspaces/${own.organizationId}`);
    await sees(t("team.existingAccountsOnly"));

    signInAs(null);
    const form = () => screen.queryByRole("button", { name: t("auth.register.submit") });
    const link = () => screen.queryByRole("link", { name: t("auth.signIn.register") });
    const callbackUrl = (value: string) => encodeURIComponent(`/app/workspace-invitations/accept?token=${value}`);
    await visit("/auth/register");
    expect(form()).toBeNull();
    await sees(t("auth.register.closed"));
    await visit(`/auth/register?callbackUrl=${callbackUrl("unknown")}`);
    expect(form()).toBeNull();
    await sees(t("auth.register.closedLink"));
    await visit(`/auth/register?callbackUrl=${callbackUrl(token)}`);
    expect(form()).not.toBeNull();

    await visit("/auth/login");
    expect(link()).toBeNull();
    await visit(`/auth/login?callbackUrl=${callbackUrl(token)}`);
    expect(link()?.getAttribute("href")).toBe(`/auth/register?callbackUrl=${callbackUrl(token)}`);
  });
});

describe("PAGE-INT-08 what a client opens from a link", () => {
  it("the invoice, its payment and the history of the client", async () => {
    const { actor, client } = await workspace();
    const invoice = await createInvoice(db, actor, { ...content(client), currency: "USD", dueAt: null, status: "SENT" });
    signInAs(null);
    const path = `/share/${invoice.id}?token=${encodeURIComponent(createInvoiceShareToken(invoice.id))}`;
    const { container } = await visit(path);
    expect(container.textContent).toContain(invoice.number);
    await press(t("share.payNow"));
    await waitFor(async () => expect(await db.paymentAttempt.count({ where: { invoiceId: invoice.id, status: "PENDING" } })).toBe(1));

    const portal = new URL(portalLink({ id: client.id, portalVersion: client.portalVersion }));
    expect((await visit(portal.pathname + portal.search)).container.textContent).toContain(invoice.number);
    for (const wrong of [`/share/${invoice.id}?token=x`, `/share/${invoice.id}`, `/share/clients/${client.id}?token=x`, `/receipts/unknown/verify?token=x`]) {
      await expect(visit(wrong).then(({ container: page }) => page.textContent), wrong).rejects.toMatchObject({ digest: expect.stringContaining("404") });
    }
  });

  it("an invoice without a way to pay online, when the workspace is not on the list", async () => {
    const { actor, client } = await workspace();
    const invoice = await createInvoice(db, actor, { ...content(client), currency: "USD", dueAt: null, status: "SENT" });
    const pay = () => screen.queryByRole("button", { name: t("invoices.actions.takePayment") });
    await visit(`/app/invoices/${invoice.id}`);
    expect(pay()).not.toBeNull();
    vi.stubEnv("ONLINE_PAYMENT_WORKSPACE_IDS", "another-workspace");
    await visit(`/app/invoices/${invoice.id}`);
    expect(pay()).toBeNull();
    signInAs(null);
    const { container } = await visit(`/share/${invoice.id}?token=${encodeURIComponent(createInvoiceShareToken(invoice.id))}`);
    expect(container.textContent).toContain(invoice.number);
    expect(screen.queryByRole("button", { name: t("share.payNow") })).toBeNull();
  });

  it("a receipt, recorded once an hour however often it is opened, and not without limit", async () => {
    const { actor, organizationId, client } = await workspace();
    const invoice = await createInvoice(db, actor, { ...content(client), dueAt: null, status: "SENT" });
    const { payment } = await recordPayment(db, actor, invoice.id, { amount: 1_000_000, paidAt: new Date(), method: "cash" });
    const { receipt, verifyToken } = await createReceipt(db, { paymentId: payment.id, organizationId, positionPreset: "bottom_right", stampCompanySealEnabled: false, stampPaidEnabled: true, signatureEnabled: false, actor: "test" });
    signInAs(null);
    const path = `/receipts/${receipt.id}/verify?token=${verifyToken}`;
    for (let visits = 0; visits < 3; visits += 1) expect((await visit(path)).container.textContent).toContain(receipt.receiptNo);
    expect(await db.receiptAuditLog.count({ where: { receiptId: receipt.id, action: "VERIFY_SUCCESS" } })).toBe(1);

    clearRateLimiters();
    for (let visits = 0; visits < 60; visits += 1) await sharedPageLimit();
    cleanup();
    const { container } = await openPage(path);
    expect(container.textContent).toContain(t("errors.RATE_LIMITED"));
    expect(container.textContent).not.toContain(receipt.receiptNo);
  });

  it("a quote, and the answer to it", async () => {
    const { actor, client } = await workspace();
    const quote = await createQuote(db, actor, { ...content(client), issuedOn: "2026-01-01", validUntil: null });
    await markQuoteSent(db, actor, quote.id);
    signInAs(null);
    await visit(quotePath(quote.id));
    await press(t("share.accept"));
    await sees(t("share.nameRequired"));
    fill(t("share.yourName"), "Budi");
    await press(t("share.accept"));
    await waitFor(async () => expect(await db.quote.findUnique({ where: { id: quote.id } })).toMatchObject({ status: "ACCEPTED" }));
  });
});
