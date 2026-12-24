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
