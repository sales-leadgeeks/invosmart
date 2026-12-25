import { execFileSync } from "node:child_process";
import { readFileSync, statSync } from "node:fs";

import { describe, expect, it } from "vitest";

const FILES = ["sleeping-nota", "paid-stamp", "sleeping-envelope"].map((name) => `components/motion/lottie/${name}.json`);

/** Every object in the file, however deep. */
const objects = (value: unknown): Array<Record<string, unknown>> =>
  Array.isArray(value) ? value.flatMap(objects) : value && typeof value === "object" ? [value as Record<string, unknown>, ...Object.values(value).flatMap(objects)] : [];

describe("the Lottie animations", () => {
  it.each(FILES)("%s is small, and only shapes", (file) => {
    expect(statSync(file).size).toBeLessThan(15 * 1024);
    const animation = JSON.parse(readFileSync(file, "utf8")) as { layers: Array<{ ty: number }>; assets: unknown[]; fr: number; op: number };
    expect(animation.layers.every(({ ty }) => ty === 4)).toBe(true);
    expect(animation.assets).toEqual([]);
    // Nothing moves by itself for more than five seconds (WCAG 2.2.2).
    expect(animation.op / animation.fr).toBeLessThan(5);
    for (const part of objects(animation)) {
      // Expressions, effects, texts and images.
      expect(typeof part.x === "string" || "ef" in part || "t" in part && typeof part.t === "object" || "refId" in part).toBe(false);
      // A color without its token could not follow the theme.
      if (part.ty === "fl" || part.ty === "st") expect(part.cl).toMatch(/^art-[a-z]+(-line)?$/);
      if (part.ty === "gf") expect(part.nm).toMatch(/^(c1|c2|c3|white)( (c1|c2|c3|white))+$/);
    }
  });

  it("are what the script writes today", () => {
    const before = FILES.map((file) => readFileSync(file, "utf8"));
    execFileSync(process.execPath, ["scripts/generate-lottie.mjs"]);
    expect(FILES.map((file) => readFileSync(file, "utf8"))).toEqual(before);
  });
});
