// Every text a person can see exists in both languages. TypeScript already
// rejects an unknown literal key in t("..."), because MessageKey is the English
// dictionary; this covers what types cannot see.
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";

import ts from "typescript";
import { describe, expect, it } from "vitest";

import { notFoundError } from "../errors";
import en from "../i18n/locales/en.json";
import id from "../i18n/locales/id.json";

const ROOT = path.resolve(import.meta.dirname, "../..");
/** Pages for the people who run the platform, in one language. */
const OPERATOR_PAGES = ["app/app/admin/", "app/devtools/"];
/** Codes a person never causes; describeError() shows its general text for them. */
const UNEXPECTED_CODES = new Set(["INTERNAL_ERROR", "INVOICE_ID_MISMATCH"]);
/** Names and formats, the same in every language. */
const SAME_EVERYWHERE = new Set(["InvoSmart", "Slack", "PPN", "https://", "https://hooks.slack.com/services/…", "INV-202612-001"]);
const VISIBLE_ATTRIBUTES = /^(alt|title|label|placeholder|description|hint|summary|legend|aria-(label|description|roledescription|valuetext))$|Label$/;

const leaves = (value: object, prefix = ""): Array<[string, string]> =>
  Object.entries(value).flatMap(([key, child]): Array<[string, string]> =>
    typeof child === "string" ? [[prefix + key, child]] : leaves(child, `${prefix}${key}.`),
  );

const texts = { en: new Map(leaves(en)), id: new Map(leaves(id)) };

const sources = (folder: string, extension: RegExp): string[] =>
  readdirSync(path.join(ROOT, folder), { recursive: true, encoding: "utf8" })
    .map((file) => `${folder}/${file}`)
    .filter((file) => extension.test(file) && !/__tests__|\.test\./.test(file));

const parse = (file: string) => ts.createSourceFile(file, readFileSync(path.join(ROOT, file), "utf8"), ts.ScriptTarget.Latest, true);

const visit = (node: ts.Node, visitor: (node: ts.Node) => void): void => {
  visitor(node);
  ts.forEachChild(node, (child) => visit(child, visitor));
};

const at = (file: string, node: ts.Node) => `${file}:${node.getSourceFile().getLineAndCharacterOfPosition(node.getStart()).line + 1}`;

/** The texts an expression can evaluate to, as far as they are written in it. */
const literals = (node: ts.Node | undefined): string[] => {
  if (!node) return [];
  if (ts.isStringLiteralLike(node)) return [node.text];
  if (ts.isTemplateExpression(node)) return [[node.head.text, ...node.templateSpans.map(({ literal }) => literal.text)].join(" ")];
  if (ts.isJsxExpression(node) || ts.isParenthesizedExpression(node)) return literals(node.expression);
  if (ts.isConditionalExpression(node)) return [...literals(node.whenTrue), ...literals(node.whenFalse)];
  if (ts.isBinaryExpression(node)) return [...literals(node.left), ...literals(node.right)];
  return [];
};

const visibleTexts = (node: ts.Node): string[] => {
  if (ts.isJsxText(node)) return [node.text];
  if (ts.isJsxAttribute(node)) return VISIBLE_ATTRIBUTES.test(node.name.getText()) ? literals(node.initializer) : [];
  // notify({ title: ... }) and lists of options.
  if (ts.isPropertyAssignment(node)) return VISIBLE_ATTRIBUTES.test(node.name.getText()) ? literals(node.initializer).filter((text) => !texts.en.has(text)) : [];
  return ts.isJsxExpression(node) && (ts.isJsxElement(node.parent) || ts.isJsxFragment(node.parent)) ? literals(node) : [];
};

describe("translations", () => {
  it("exist in both languages, with the same placeholders", () => {
    expect([...texts.id.keys()].sort()).toEqual([...texts.en.keys()].sort());
    const placeholders = (text = "") => [...text.matchAll(/\{+(\w+)\}+/g)].map(([, name]) => name).sort().join();
    const different = [...texts.en].filter(([key, text]) => placeholders(text) !== placeholders(texts.id.get(key))).map(([key]) => key);
    expect(different).toEqual([]);
    expect([...texts.en, ...texts.id].filter(([, text]) => !text.trim())).toEqual([]);
  });

  it("exist for keys that are put together at run time", () => {
    const keys = [...texts.en.keys()];
    const missing: string[] = [];
    for (const file of [...sources("app", /\.tsx?$/), ...sources("components", /\.tsx?$/), ...sources("lib", /\.tsx?$/)]) {
      visit(parse(file), (node) => {
        if (!ts.isCallExpression(node) || node.expression.getText() !== "t") return;
        let key = node.arguments[0];
        if (key && ts.isAsExpression(key)) key = key.expression;
        if (!key || !ts.isTemplateExpression(key)) return;
        const pattern = [key.head.text, ...key.templateSpans.map(({ literal }) => literal.text)].map((part) => part.replaceAll(".", "\\.")).join("[^.]+");
        if (!keys.some((candidate) => new RegExp(`^${pattern}$`).test(candidate))) missing.push(`${at(file, node)} ${key.getText()}`);
      });
    }
    expect(missing).toEqual([]);
  });

  it("exist for every error code the app can answer with", () => {
    const missing = new Set<string>();
    for (const file of [...sources("app/api", /\.ts$/), ...sources("lib", /\.ts$/)]) {
      // The public API answers programs, in English.
      if (/api[/-]v1/.test(file)) continue;
      const source = readFileSync(path.join(ROOT, file), "utf8");
      const codes = [
        ...[...source.matchAll(/(?:new DomainError\(\s*|errorResponse\([^,]+,\s*)"([A-Z_]+)"/g)].map(([, code]) => code),
        ...[...source.matchAll(/notFoundError\("([^"]+)"\)/g)].map(([, entity]) => notFoundError(entity).code),
      ];
      for (const code of codes) if (!texts.en.has(`errors.${code}`) && !UNEXPECTED_CODES.has(code)) missing.add(`${file} ${code}`);
    }
    expect([...missing]).toEqual([]);
  });

  it("are used for all text in pages and components", () => {
    const hardCoded: string[] = [];
    for (const file of [...sources("app", /\.tsx$/), ...sources("components", /\.tsx$/), ...sources("context", /\.tsx$/)]) {
      if (OPERATOR_PAGES.some((folder) => file.startsWith(folder))) continue;
      visit(parse(file), (node) => {
        for (const text of visibleTexts(node).map((value) => value.replace(/\s+/g, " ").trim())) {
          if (/\p{L}{2}/u.test(text) && !SAME_EVERYWHERE.has(text)) hardCoded.push(`${at(file, node)} ${text}`);
        }
      });
    }
    expect(hardCoded).toEqual([]);
  });
});
