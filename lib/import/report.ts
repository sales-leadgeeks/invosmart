/** Why a row or an invoice cannot be imported, or what to know about it. `imports.problems.<code>` explains it. */
export type Problem = { code: string; field?: string; params?: Record<string, string> };

/** "exists" is not an error: importing the same file twice changes nothing. */
export type Outcome = "new" | "exists" | "invalid";

export type ReportItem = {
  /** Rows of the file, as a spreadsheet numbers them. */
  rows: number[];
  label: string;
  outcome: Outcome;
  problems: Problem[];
  warnings: Problem[];
  /** For invoices: what the file adds up to. */
  invoice?: { client: string; status: "DRAFT" | "SENT" | "PAID"; total: number; currency: string };
};

export type ImportReport = {
  counts: Record<Outcome, number>;
  /** The first of each outcome, problems first. */
  items: ReportItem[];
  /** Only after an import. */
  created?: number;
  /** What one request had no time for; the same request again goes on. */
  remaining?: number;
  /** An unexpected failure stopped the import; what was created stays. */
  interrupted?: boolean;
};

const SHOWN: Record<Outcome, number> = { invalid: 200, exists: 50, new: 50 };

export const buildReport = (items: ReportItem[]): ImportReport => {
  const of = (outcome: Outcome) => items.filter((item) => item.outcome === outcome);
  return {
    counts: { new: of("new").length, exists: of("exists").length, invalid: of("invalid").length },
    items: (["invalid", "exists", "new"] as const).flatMap((outcome) => of(outcome).slice(0, SHOWN[outcome])),
  };
};
