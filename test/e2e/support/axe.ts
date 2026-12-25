import { readFileSync } from "node:fs";
import path from "node:path";

import type { Page } from "@playwright/test";
import type axe from "axe-core";

// Not a <script> tag: the page's Content-Security-Policy would block it.
const AXE_SOURCE = readFileSync(path.resolve("node_modules/axe-core/axe.min.js"), "utf8");

/** WCAG 2.2 level A and AA problems on the page as it is now, one line per element. */
export const wcagProblems = async (page: Page): Promise<string[]> => {
  await page.evaluate(AXE_SOURCE);
  return page.evaluate(async () => {
    // What somebody reads, not the middle of a fade that is over in a moment.
    const fades = document.getAnimations().filter(({ timeline, effect }) => timeline === document.timeline && Number(effect?.getComputedTiming().endTime) <= 1_000);
    await Promise.allSettled(fades.map(({ finished }) => finished));
    const { violations } = await (window as unknown as { axe: typeof axe }).axe.run(document, {
      runOnly: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa", "best-practice"],
      // Off by default in axe, although it is a level AA criterion.
      rules: { "target-size": { enabled: true } },
    });
    return violations.flatMap(({ id, nodes }) =>
      nodes.map(({ target, failureSummary }) => `${id}: ${target.join(" ")} (${failureSummary?.split("\n").slice(1).join(" ").trim()})`),
    );
  });
};
