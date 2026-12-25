import { readFileSync } from "node:fs";

import { describe, expect, it } from "vitest";

import { contrastRatio, DEFAULT_THEME, normalizeHex, PAPERS, parseTheme, serializeTheme, themeVariables, type ThemeMode } from "@/lib/theme/colors";

const rgb = (channels: string) => channels.split(" ").map(Number) as [number, number, number];
const fromHex = (hex: string) => [1, 3, 5].map((index) => Number.parseInt(hex.slice(index, index + 2), 16)) as [number, number, number];
const css = readFileSync("app/globals.css", "utf8");
/** The values of a token in the light and in the dark block of the stylesheet. */
const token = (name: string, mode: ThemeMode) => {
  const [light, dark] = css.split('[data-theme="dark"] {');
  return rgb(new RegExp(`--${name}: ([\\d ]+);`).exec(mode === "light" ? light : dark)![1]);
};

describe("theme colors", () => {
  it("keeps AA contrast for any brand color in both modes", () => {
    const channel = [0, 64, 128, 192, 255];
    for (const mode of ["dark", "light"] as const) {
      for (const r of channel) for (const g of channel) for (const b of channel) {
        const color = `#${[r, g, b].map((value) => value.toString(16).padStart(2, "0")).join("")}`;
        const variables = themeVariables({ primary: color, mode });
        const pair = (left: string, right: [number, number, number]) => contrastRatio(rgb(variables[left]), right);
        expect(pair("--color-primary-fill", rgb(variables["--color-on-primary"])), `${color} fill`).toBeGreaterThanOrEqual(4.5);
        for (const [name, hex] of Object.entries(PAPERS[mode])) {
          const paper = fromHex(hex);
          expect(pair("--color-primary-ink", paper), `${color} ink on ${name} ${mode}`).toBeGreaterThanOrEqual(4.5);
          for (const [share, ratio] of [["--share-edge", 3], ["--share-example", 4.5]] as const) {
            const thin = rgb(variables["--color-primary-ink"]).map((ink, index) => paper[index] + (ink - paper[index]) * Number(variables[share])) as [number, number, number];
            expect(contrastRatio(thin, paper), `${color} ${share} on ${name} ${mode}`).toBeGreaterThanOrEqual(ratio);
          }
        }
      }
    }
  });

  it("has the papers of the stylesheet, and every state can be read on each of them", () => {
    for (const mode of ["light", "dark"] as const) {
      const { slip, ...papers } = PAPERS[mode];
      for (const [name, paper] of Object.entries(papers)) expect(token(`paper-${name}`, mode), `${name} ${mode}`).toEqual(fromHex(paper));
      expect(token("color-slip", mode)).toEqual(fromHex(slip));
      for (const ink of ["text", "success", "warning", "danger"]) {
        for (const [name, paper] of Object.entries(PAPERS[mode])) expect(contrastRatio(token(`color-${ink}`, mode), fromHex(paper)), `${ink} on ${name} ${mode}`).toBeGreaterThanOrEqual(4.5);
      }
    }
  });

  it("round-trips the cookie and falls back on anything unreadable", () => {
    const theme = { mode: "light", primary: "#aa5500" } as const;
    expect(parseTheme(serializeTheme(theme))).toEqual(theme);
    // Cookies from before there was only one color.
    expect(parseTheme("light.aa5500.00ff88")).toEqual(theme);
    expect(parseTheme(undefined)).toEqual(DEFAULT_THEME);
    expect(parseTheme("x.<script>.zz")).toEqual(DEFAULT_THEME);
    expect(normalizeHex("ABC", "#000000")).toBe("#aabbcc");
  });
});
