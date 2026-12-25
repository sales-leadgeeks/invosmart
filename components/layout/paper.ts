/** The dashboard is not a sheet but a lit desk of colored glass (app/living-surface.css). The frame around it takes part. */
export const isLivingSurface = (pathname: string): boolean => pathname === "/app/dashboard";

/** Which copy of the set a page is (docs/DESIGN.md). The colors are in app/globals.css. */
export type Paper = "original" | "copy" | "books" | "office";

const RULES: Array<[RegExp, Paper]> = [
  [/^\/(app\/admin|devtools)(\/|$)/, "office"],
  // Something is being written, or read from somewhere else.
  [/\/(new|edit|import|scan)$/, "original"],
  [/^\/app\/invoices\/templates\/[^/]+$/, "original"],
  [/^\/app\/(reports|insight|expenses)(\/|$)/, "books"],
  [/^\/app\/(invoices|quotes|clients|receipts|reminders|notifications)(\/|$)/, "copy"],
];

export const paperOf = (pathname: string): Paper => RULES.find(([pattern]) => pattern.test(pathname))?.[1] ?? "original";
