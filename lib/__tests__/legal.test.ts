import { describe, expect, it } from "vitest";

import { companyInfo } from "@/lib/company";
import type { LegalDocument, LegalSection } from "@/lib/legal/document";
import { PRIVACY_POLICY } from "@/lib/legal/privacy";
import { TERMS_OF_SERVICE } from "@/lib/legal/terms";

const count = (section: LegalSection, pattern: RegExp) => (JSON.stringify(section.body).match(pattern) ?? []).length;

/** What has to be the same in every language: order, structure and blanks to fill in. */
const shape = (sections: readonly LegalSection[]) =>
  sections.map((section) => ({
    id: section.id,
    blocks: section.body.map((block) => (typeof block === "string" ? "paragraph" : block.length)),
    company: count(section, /\{company\}/g),
    address: count(section, /\{address\}/g),
    email: count(section, /\{email\}/g),
    open: section.body.flat().filter((text) => /\[[^\]]+\]/.test(text)).length,
  }));

describe.each<[string, LegalDocument]>([
  ["privacy policy", PRIVACY_POLICY],
  ["terms of service", TERMS_OF_SERVICE],
])("%s", (_name, document) => {
  it("has the same sections, lists and placeholders in both languages", () => {
    expect(shape(document.id.sections)).toEqual(shape(document.en.sections));
  });

  it("has a unique anchor per section", () => {
    const ids = document.en.sections.map(({ id }) => id);
    expect(new Set(ids).size).toBe(ids.length);
  });
});

describe("companyInfo", () => {
  it("treats blank variables as not configured", () => {
    expect(companyInfo({ COMPANY_LEGAL_NAME: " PT Contoh ", COMPANY_ADDRESS: " " })).toEqual({
      name: "PT Contoh",
      address: null,
      email: null,
    });
  });
});
