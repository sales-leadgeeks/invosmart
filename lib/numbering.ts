import type { DbTx } from "@/lib/db";

/**
 * Document numbers: one counter per workspace, kind and month, incremented
 * atomically in the database. The counter row stays locked until the caller's
 * transaction ends, so concurrent creates queue up, a rolled-back create leaves
 * no gap, and the number of a deleted document is never handed out again.
 */
export const DOCUMENT_KINDS = {
  invoice: { prefix: "INV", digits: 3 },
  receipt: { prefix: "RCP", digits: 4 },
  quote: { prefix: "QUO", digits: 3 },
  creditNote: { prefix: "CN", digits: 3 },
} as const;

export type DocumentKind = keyof typeof DOCUMENT_KINDS;

/** Pre-workspace rows (WORKSPACE_AUTH_MODE=compat) number per user. */
export const numberingScope = (owner: { organizationId: string | null; userId: string }) =>
  owner.organizationId ?? `user:${owner.userId}`;

/** "202612" in the workspace's time zone, so December ends at its midnight. */
export const numberingPeriod = (date: Date, timeZone: string): string => {
  const parts = new Intl.DateTimeFormat("en-US", { timeZone, year: "numeric", month: "2-digit" }).formatToParts(date);
  const part = (type: Intl.DateTimeFormatPartTypes) => parts.find((entry) => entry.type === type)?.value ?? "";
  return `${part("year")}${part("month")}`;
};

type NumberingDb = Pick<DbTx, "$queryRaw" | "$executeRaw">;

export type NextNumberInput = { scope: string; kind: DocumentKind; date: Date; timeZone: string };

/** Must run in the transaction that inserts the document. */
export const nextDocumentNumber = async (
  tx: NumberingDb,
  { scope, kind, date, timeZone }: NextNumberInput,
): Promise<string> => {
  const { prefix, digits } = DOCUMENT_KINDS[kind];
  const period = numberingPeriod(date, timeZone);
  const [row] = await tx.$queryRaw<Array<{ lastValue: number }>>`
    INSERT INTO "NumberSequence" ("scope", "kind", "period", "lastValue", "updatedAt")
    VALUES (${scope}, ${prefix}, ${period}, 1, CURRENT_TIMESTAMP)
    ON CONFLICT ("scope", "kind", "period")
    DO UPDATE SET "lastValue" = "NumberSequence"."lastValue" + 1, "updatedAt" = CURRENT_TIMESTAMP
    RETURNING "lastValue"`;
  return `${prefix}-${period}-${String(row.lastValue).padStart(digits, "0")}`;
};

/**
 * Moves the counter past a number that did not come from it (an imported
 * invoice), so it is not handed out again. Other formats are ignored.
 */
export const reserveDocumentNumber = async (
  tx: NumberingDb,
  { scope, kind, number }: { scope: string; kind: DocumentKind; number: string },
): Promise<void> => {
  const { prefix } = DOCUMENT_KINDS[kind];
  const match = new RegExp(`^${prefix}-(\\d{6})-(\\d{1,8})$`).exec(number);
  if (!match) return;
  await tx.$executeRaw`
    INSERT INTO "NumberSequence" ("scope", "kind", "period", "lastValue", "updatedAt")
    VALUES (${scope}, ${prefix}, ${match[1]}, ${Number(match[2])}, CURRENT_TIMESTAMP)
    ON CONFLICT ("scope", "kind", "period")
    DO UPDATE SET "lastValue" = GREATEST("NumberSequence"."lastValue", EXCLUDED."lastValue"), "updatedAt" = CURRENT_TIMESTAMP`;
};
