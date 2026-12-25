import type { Locale } from "@/lib/i18n/core";

/**
 * The legal texts live outside the message dictionaries, which every page sends
 * to the browser. `{company}`, `{address}` and `{email}` come from
 * lib/company.ts; text in [square brackets] still has to be completed and is
 * highlighted on the page.
 */
export type LegalBlock = string | readonly string[];

export type LegalSection = {
  /** The anchor in the URL; the same in every language. */
  id: string;
  title: string;
  /** A string is a paragraph, a list of strings is a bullet list. */
  body: readonly LegalBlock[];
};

export type LegalDocument = Record<Locale, { title: string; summary: string; sections: readonly LegalSection[] }>;

/** Date of the current wording; change it together with the texts. */
export const LEGAL_UPDATED_AT = new Date("2026-12-24T00:00:00Z");
