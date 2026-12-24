// MIG-INT: the migration chain on databases that already contain data.
import { afterEach, describe, expect, it } from "vitest";

import { MigrationReplay } from "./harness/migrations";

const REPAIR = "20260811120000_repair_client_and_missing_columns";
const BEFORE_WORKSPACES = "20260812173000_payment_attempts_events";
const V1_2_RELEASE = "20261017090000_autonomy_loop_state";

let replay: MigrationReplay | null = null;

afterEach(async () => {
  await replay?.close();
  replay = null;
});

const start = async () => (replay = await MigrationReplay.start());

const insertLegacyUser = async (r: MigrationReplay, id: string) => {
  await r.pg.query(`INSERT INTO "User" ("id","email","name","updatedAt") VALUES ($1,$2,$3,now())`, [id, `${id}@invosmart.test`, id]);
};

describe("MIG-INT-01 workspace backfill of a pre-workspace database", () => {
  it("moves user-owned invoices, clients and templates into the personal workspace unchanged", async () => {
    const r = await start();
    await r.upTo(BEFORE_WORKSPACES);
    await insertLegacyUser(r, "u1");
    await insertLegacyUser(r, "u2");
    for (const user of ["u1", "u2"]) {
      await r.pg.query(
        `INSERT INTO "Client" ("id","userId","name","email","updatedAt") VALUES ($1,$2,'PT Lama','lama@example.test',now())`,
        [`c-${user}`, user],
      );
      await r.pg.query(
        `INSERT INTO "Invoice" ("id","number","client","items","subtotal","tax","total","issuedAt","userId","clientId","updatedAt")
         VALUES ($1,$2,'PT Lama','[{"name":"Jasa","qty":2,"price":50000}]',100000,10000,110000,now(),$3,$4,now())`,
        [`i-${user}`, `INV-${user}`, user, `c-${user}`],
      );
    }

    await r.toLatest();

    const invoices = await r.rows<{ id: string; userId: string; owner: string; clientId: string }>(
      `SELECT i."id", i."userId", m."userId" AS owner, i."clientId"
       FROM "Invoice" i JOIN "Membership" m ON m."organizationId" = i."organizationId" ORDER BY i."id"`,
    );
    expect(invoices).toEqual([
      { id: "i-u1", userId: "u1", owner: "u1", clientId: "c-u1" },
      { id: "i-u2", userId: "u2", owner: "u2", clientId: "c-u2" },
    ]);
    expect(await r.rows(`SELECT count(*)::int AS n FROM "Client" WHERE "organizationId" IS NULL`)).toEqual([{ n: 0 }]);
  });
});

describe("MIG-INT-02 reconciling a database that already has the later migrations", () => {
  it("applies the repair and drift migrations over existing rows without changing them, more than once", async () => {
    const r = await start();
    await r.upTo(V1_2_RELEASE);
    // The shape `prisma db push` left behind on early databases.
    await r.pg.exec(`CREATE UNIQUE INDEX "client_user_email" ON "Client"("userId","email")`);
    await insertLegacyUser(r, "u1");
    await r.pg.exec(`
      INSERT INTO "Organization" ("id","name","updatedAt") VALUES ('o1','Satu',now()),('o2','Dua',now());
      INSERT INTO "Membership" ("id","organizationId","userId","role","updatedAt")
        VALUES ('m1','o1','u1','OWNER',now()),('m2','o2','u1','OWNER',now());
      INSERT INTO "Client" ("id","userId","organizationId","name","email","updatedAt")
        VALUES ('c1','u1','o1','PT Satu','sama@example.test',now());
      INSERT INTO "Invoice" ("id","number","client","items","subtotal","tax","total","issuedAt","userId","organizationId","clientId","updatedAt")
        VALUES ('i1','INV-1','PT Satu','[]',100,10,110,now(),'u1','o1','c1',now()),
               ('i2','INV-2','Hilang','[]',100,10,110,now(),'u1','o1','gone',now());
    `);
    const before = await r.rows(`SELECT "id","number","organizationId" FROM "Invoice" ORDER BY "id"`);

    await r.apply(REPAIR);
    await r.toLatest();
    await r.apply(REPAIR);
    await r.apply("20261224090000_reconcile_schema_drift");

    expect(await r.rows(`SELECT "id","number","organizationId" FROM "Invoice" ORDER BY "id"`)).toEqual(before);
    // The dangling client reference is cleared, the real one is kept.
    expect(await r.rows(`SELECT "id","clientId" FROM "Invoice" ORDER BY "id"`)).toEqual([
      { id: "i1", clientId: "c1" },
      { id: "i2", clientId: null },
    ]);
    // The same client email is now accepted in the user's other workspace...
    await r.pg.exec(`INSERT INTO "Client" ("id","userId","organizationId","name","email","updatedAt")
      VALUES ('c2','u1','o2','PT Satu','sama@example.test',now())`);
    // ...and still rejected twice in one workspace.
    await expect(
      r.pg.exec(`INSERT INTO "Client" ("id","userId","organizationId","name","email","updatedAt")
        VALUES ('c3','u1','o2','PT Satu','sama@example.test',now())`),
    ).rejects.toThrow(/client_organization_email/);
  });
});

describe("MIG-INT-03 money moves to minor units", () => {
  const MONEY = "20261224100000_money_minor_units";
  type Row = {
    id: string;
    currency: string;
    lineItems: Array<Record<string, unknown>>;
    items: unknown;
    subtotalMinor: number;
    taxMinor: number;
    totalMinor: number;
    subtotal: number;
    tax: number;
    total: number;
  };

  const invoiceRow = async (r: MigrationReplay, id: string) => {
    const [row] = await r.rows<Row>(`SELECT * FROM "Invoice" WHERE "id" = $1`, [id]);
    // PGlite returns BIGINT as number while it is a safe integer.
    return row;
  };

  const insertOldInvoice = (r: MigrationReplay, id: string, currency: string, items: string, amounts: [number, number, number]) =>
    r.pg.query(
      `INSERT INTO "Invoice" ("id","number","client","items","subtotal","tax","total","currency","issuedAt","userId","updatedAt")
       VALUES ($1,$1,'Lama',$2::jsonb,$3,$4,$5,$6,now(),'u1',now())`,
      [id, items, ...amounts, currency],
    );

  const beforeMoney = async () => {
    const r = await start();
    await r.upTo("20261224090000_reconcile_schema_drift");
    await insertLegacyUser(r, "u1");
    return r;
  };

  it("preserves the value of every existing row in every table", async () => {
    const r = await beforeMoney();
    const items = JSON.stringify([
      { name: "Desain", qty: 2, price: 50 },
      { name: "Gratis", qty: 1, price: 0 },
      { description: "Bentuk lama", quantity: 1, rate: 25, amount: 25 },
    ]);
    await insertOldInvoice(r, "usd", "USD", items, [125, 13, 138]);
    await insertOldInvoice(r, "idr", "IDR", items, [2_147_483_647, 0, 2_147_483_647]);
    await insertOldInvoice(r, "jpy", " jpy ", items, [125, 13, 138]);
    await insertOldInvoice(r, "chf", "chf", "[]", [7, 0, 7]);
    await insertOldInvoice(r, "text", "USD", JSON.stringify(JSON.stringify([{ name: "x", qty: 1, price: 9 }])), [9, 0, 9]);
    await insertOldInvoice(r, "broken", "USD", JSON.stringify("not json"), [9, 0, 9]);
    await r.pg.exec(`
      INSERT INTO "InvoiceTemplate" ("id","name","client","items","subtotal","tax","total","currency","userId","updatedAt")
        VALUES ('t1','T','Lama','[{"name":"x","qty":1,"price":40}]',40,4,44,'EUR','u1',now());
      INSERT INTO "PaymentAttempt" ("id","invoiceId","provider","idempotencyKey","amount","currency","updatedAt")
        VALUES ('a1','usd','stripe','k1',138,'USD',now()),('a2','idr','midtrans','k2',150000,'IDR',now());
      INSERT INTO "PaymentEvent" ("id","attemptId","provider","providerEventId","eventType","status","amount","currency")
        VALUES ('e1','a1','stripe','pe1','SETTLED','SETTLED',138,NULL),('e2','a1','stripe','pe2','EXPIRED','EXPIRED',NULL,NULL),
               ('e3','a2','midtrans','pe3','SETTLED','SETTLED',150000,'IDR');
      INSERT INTO "Payment" ("id","invoiceId","paidAmount","refundedAmount","paidCurrency","paidAt","updatedAt")
        VALUES ('p1','usd',138,38,'USD',now(),now()),('p2','idr',150000,50000,'IDR',now(),now());
    `);
    const before = await r.rows<Row>(`SELECT "id","subtotal","tax","total","items" FROM "Invoice" ORDER BY "id"`);

    await r.apply(MONEY);

    expect(await r.rows(`SELECT "id","subtotal","tax","total","items" FROM "Invoice" ORDER BY "id"`)).toEqual(before);
    expect(await invoiceRow(r, "usd")).toMatchObject({
      currency: "USD",
      subtotalMinor: 12_500,
      taxMinor: 1_300,
      totalMinor: 13_800,
      lineItems: [
        { name: "Desain", qty: 2, price: 5_000 },
        { name: "Gratis", qty: 1, price: 0 },
        { description: "Bentuk lama", quantity: 1, rate: 2_500, amount: 2_500 },
      ],
    });
    expect(await invoiceRow(r, "idr")).toMatchObject({ totalMinor: 2_147_483_647, lineItems: JSON.parse(items) });
    expect(await invoiceRow(r, "jpy")).toMatchObject({ currency: "JPY", totalMinor: 138, lineItems: JSON.parse(items) });
    expect(await invoiceRow(r, "chf")).toMatchObject({ currency: "CHF", totalMinor: 700, lineItems: [] });
    expect(await invoiceRow(r, "text")).toMatchObject({ totalMinor: 900, lineItems: [{ name: "x", qty: 1, price: 900 }] });
    expect(await invoiceRow(r, "broken")).toMatchObject({ totalMinor: 900, lineItems: "not json" });
    expect(await r.rows(`SELECT "totalMinor","lineItems" FROM "InvoiceTemplate"`)).toEqual([
      { totalMinor: 4_400, lineItems: [{ name: "x", qty: 1, price: 4_000 }] },
    ]);
    expect(await r.rows(`SELECT "id","amountMinor" FROM "PaymentAttempt" ORDER BY "id"`)).toEqual([
      { id: "a1", amountMinor: 13_800 },
      { id: "a2", amountMinor: 150_000 },
    ]);
    expect(await r.rows(`SELECT "id","amountMinor" FROM "PaymentEvent" ORDER BY "id"`)).toEqual([
      { id: "e1", amountMinor: 13_800 },
      { id: "e2", amountMinor: null },
      { id: "e3", amountMinor: 150_000 },
    ]);
    expect(await r.rows(`SELECT "id","paidAmountMinor","refundedAmountMinor" FROM "Payment" ORDER BY "id"`)).toEqual([
      { id: "p1", paidAmountMinor: 13_800, refundedAmountMinor: 3_800 },
      { id: "p2", paidAmountMinor: 150_000, refundedAmountMinor: 50_000 },
    ]);
  });

  it("keeps rows written by the previous release correct while both releases run", async () => {
    const r = await beforeMoney();
    await r.apply(MONEY);

    await insertOldInvoice(r, "old", "USD", `[{"name":"x","qty":2,"price":10}]`, [20, 2, 22]);
    expect(await invoiceRow(r, "old")).toMatchObject({ totalMinor: 2_200, taxMinor: 200, lineItems: [{ name: "x", qty: 2, price: 1_000 }] });

    await r.pg.exec(`UPDATE "Invoice" SET "items" = '[{"name":"x","qty":3,"price":10}]', "subtotal" = 30, "tax" = 3, "total" = 33 WHERE "id" = 'old'`);
    expect(await invoiceRow(r, "old")).toMatchObject({ totalMinor: 3_300, lineItems: [{ name: "x", qty: 3, price: 1_000 }] });

    await r.pg.exec(`UPDATE "Invoice" SET "status" = 'SENT' WHERE "id" = 'old'`);
    expect(await invoiceRow(r, "old")).toMatchObject({ totalMinor: 3_300, total: 33 });

    await r.pg.exec(`
      INSERT INTO "PaymentAttempt" ("id","invoiceId","provider","idempotencyKey","amount","currency","updatedAt")
        VALUES ('a1','old','stripe','k1',33,'USD',now());
      INSERT INTO "PaymentEvent" ("id","attemptId","provider","providerEventId","eventType","status","amount","currency")
        VALUES ('e1','a1','stripe','pe1','SETTLED','SETTLED',33,'USD'),('e2','a1','stripe','pe2','EXPIRED','EXPIRED',NULL,NULL);
      INSERT INTO "Payment" ("id","invoiceId","paidAmount","paidCurrency","paidAt","updatedAt") VALUES ('p1','old',33,'USD',now(),now());
      UPDATE "Payment" SET "refundedAmount" = 5 WHERE "id" = 'p1';
    `);
    expect(await r.rows(`SELECT "amountMinor" FROM "PaymentAttempt"`)).toEqual([{ amountMinor: 3_300 }]);
    expect(await r.rows(`SELECT "amountMinor" FROM "PaymentEvent" ORDER BY "id"`)).toEqual([{ amountMinor: 3_300 }, { amountMinor: null }]);
    expect(await r.rows(`SELECT "paidAmountMinor","refundedAmountMinor" FROM "Payment"`)).toEqual([
      { paidAmountMinor: 3_300, refundedAmountMinor: 500 },
    ]);
  });

  it("keeps the legacy columns readable for a rollback when the new release writes", async () => {
    const r = await beforeMoney();
    await r.apply(MONEY);
    const insertNew = (id: string, currency: string, price: number) =>
      r.pg.query(
        `INSERT INTO "Invoice" ("id","number","client","lineItems","subtotalMinor","taxMinor","totalMinor","currency","issuedAt","userId","updatedAt")
         VALUES ($1,$1,'Baru',$2::jsonb,$3,0,$3,$4,now(),'u1',now())`,
        [id, JSON.stringify([{ name: "x", qty: 1, price }]), price, currency],
      );

    await insertNew("cents", "USD", 1_050);
    expect(await invoiceRow(r, "cents")).toMatchObject({ totalMinor: 1_050, total: 11, items: [{ name: "x", qty: 1, price: 11 }] });

    await insertNew("large", "IDR", 5_000_000_000);
    expect(await invoiceRow(r, "large")).toMatchObject({ totalMinor: 5_000_000_000, total: 2_147_483_647 });

    await r.pg.exec(`UPDATE "Invoice" SET "totalMinor" = 2000, "subtotalMinor" = 2000 WHERE "id" = 'cents'`);
    expect(await invoiceRow(r, "cents")).toMatchObject({ totalMinor: 2_000, total: 20, subtotal: 20 });

    await r.pg.exec(`UPDATE "Invoice" SET "currency" = 'IDR' WHERE "id" = 'cents'`);
    expect(await invoiceRow(r, "cents")).toMatchObject({ totalMinor: 2_000, total: 2_000 });
  });
});

describe("MIG-INT-06 expenses", () => {
  it("adds the tables to a database with data and gives a workspace its categories only once", async () => {
    const r = await start();
    await r.upTo("20261224130000_invoice_ledger");
    await insertLegacyUser(r, "u1");
    await r.pg.exec(`
      INSERT INTO "Organization" ("id","name","updatedAt") VALUES ('o1','Satu',now());
      INSERT INTO "Client" ("id","userId","organizationId","name","updatedAt") VALUES ('c1','u1','o1','PT Satu',now());
    `);
    await r.toLatest();

    await r.pg.exec(`
      INSERT INTO "ExpenseCategory" ("id","organizationId","key","updatedAt") VALUES ('k1','o1','meals',now());
      INSERT INTO "ExpenseCategory" ("id","organizationId","name","updatedAt") VALUES ('k2','o1','Studio',now()),('k3','o1','Lain',now());
      INSERT INTO "Expense" ("id","organizationId","spentOn","vendor","categoryId","clientId","amountMinor","updatedAt")
        VALUES ('e1','o1','2026-01-31','Toko','k1','c1',5000000000,now());
    `);
    await expect(r.pg.exec(`INSERT INTO "ExpenseCategory" ("id","organizationId","key","updatedAt") VALUES ('k4','o1','meals',now())`)).rejects.toThrow(/expense_category_organization_key/);
    await expect(r.pg.exec(`DELETE FROM "ExpenseCategory" WHERE "id" = 'k1'`)).rejects.toThrow(/Expense_categoryId_fkey/);

    await r.pg.exec(`DELETE FROM "Client" WHERE "id" = 'c1'`);
    expect(await r.rows(`SELECT "clientId","amountMinor","taxMinor","currency","source" FROM "Expense"`)).toEqual([
      { clientId: null, amountMinor: 5_000_000_000, taxMinor: 0, currency: "IDR", source: "manual" },
    ]);
    await r.pg.exec(`DELETE FROM "Organization" WHERE "id" = 'o1'`);
    expect(await r.rows(`SELECT count(*)::int AS n FROM "Expense"`)).toEqual([{ n: 0 }]);
  });
});

describe("MIG-INT-08 account security", () => {
  it("counts Google accounts as confirmed, leaves password accounts to confirm theirs, and keeps sessions valid", async () => {
    const r = await start();
    await r.upTo("20261224130000_invoice_ledger");
    await insertLegacyUser(r, "google");
    await insertLegacyUser(r, "password");
    await r.pg.exec(`UPDATE "User" SET "password" = 'hash' WHERE "id" = 'password'`);
    await r.toLatest();
    expect(await r.rows(`SELECT "id", "emailVerifiedAt" = "createdAt" AS confirmed, "sessionVersion" FROM "User" ORDER BY "id"`)).toEqual([
      { id: "google", confirmed: true, sessionVersion: 0 },
      { id: "password", confirmed: null, sessionVersion: 0 },
    ]);
  });
});

describe("MIG-INT-09 agent actions", () => {
  it("dates the recommendations that were done and leaves older actions without a state to revert to", async () => {
    const r = await start();
    await r.upTo("20261225220000_expenses");
    await r.pg.exec(`
      INSERT INTO "OptimizationLog" ("id","route","change","impact","status","updatedAt") VALUES
        ('done','/a','x','y','APPLIED','2026-11-05T10:00:00Z'),('open','/b','x','y','PENDING','2026-11-05T10:00:00Z');
      INSERT INTO "AiAutoAction" ("actionType","reason","updatedAt") VALUES ('SCHEDULE_UPDATE','Auto schedule',now());
      INSERT INTO "FederationInboundEvent" ("id","eventId","tenantId","type","signatureAlgorithm","signatureHash","eventTimestamp","accepted")
        VALUES ('f1','e1','peer','telemetry_sync','hmac-sha256','h1',now(),true);
    `);
    await r.toLatest();
    expect(await r.rows(`SELECT "id", "appliedAt" = "updatedAt" AS dated, "evaluatedAt" FROM "OptimizationLog" ORDER BY "id"`)).toEqual([
      { id: "done", dated: true, evaluatedAt: null },
      { id: "open", dated: null, evaluatedAt: null },
    ]);
    expect(await r.rows(`SELECT "status","target","previousState","newState" FROM "AiAutoAction"`)).toEqual([
      { status: "applied", target: null, previousState: null, newState: null },
    ]);
    expect(await r.rows(`SELECT "payload" FROM "FederationInboundEvent"`)).toEqual([{ payload: null }]);
    await r.pg.exec(`INSERT INTO "AiAutoAction" ("actionType","updatedAt") VALUES ('WINNER_SELECTED',now()),('RECOMMENDATION_WITHDRAWN',now())`);
  });
});

describe("MIG-INT-10 access that outlived a role", () => {
  it("ends the keys and invitations of people who no longer manage the workspace, and no others", async () => {
    const r = await start();
    await r.upTo("20261227100000_workspace_setup");
    for (const id of ["owner", "admin", "member", "gone"]) await insertLegacyUser(r, id);
    await r.pg.exec(`
      INSERT INTO "Organization" ("id","name","updatedAt") VALUES ('o1','Satu',now()),('o2','Dua',now());
      INSERT INTO "Membership" ("id","organizationId","userId","role","updatedAt") VALUES
        ('m1','o1','owner','OWNER',now()),('m2','o1','admin','ADMIN',now()),('m3','o1','member','MEMBER',now()),('m4','o2','gone','OWNER',now());
    `);
    for (const id of ["owner", "admin", "member", "gone"]) {
      await r.pg.query(`INSERT INTO "ApiKey" ("id","organizationId","createdById","name","prefix","secretHash","scopes","updatedAt") VALUES ($1,'o1',$1,'k',$1,'h','{invoices:read}',now())`, [id]);
      await r.pg.query(`INSERT INTO "WorkspaceInvitation" ("id","organizationId","email","tokenHash","expiresAt","invitedById","updatedAt") VALUES ($1,'o1','x@example.test',$1,now() + interval '1 day',$1,now())`, [id]);
    }
    await r.toLatest();
    const revoked = [{ id: "admin", revoked: false }, { id: "gone", revoked: true }, { id: "member", revoked: true }, { id: "owner", revoked: false }];
    for (const table of ["ApiKey", "WorkspaceInvitation"]) {
      expect(await r.rows(`SELECT "id", "revokedAt" IS NOT NULL AS revoked FROM "${table}" ORDER BY "id"`), table).toEqual(revoked);
    }
  });
});
