import { readFileSync } from "node:fs";

import { describe, expect, it } from "vitest";

import { contrastRatio, DEFAULT_THEME, MODE_BACKGROUND, normalizeHex, parseTheme, serializeTheme, surfaceSet, surfacesOf, themeVariables, type ThemeMode } from "@/lib/theme/colors";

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
        for (const paper of surfacesOf({ primary: color, mode })) {
          const name = paper.join(" ");
          expect(pair("--color-primary-ink", paper), `${color} ink on ${name} ${mode}`).toBeGreaterThanOrEqual(4.5);
          for (const [share, ratio] of [["--share-edge", 3], ["--share-example", 4.5]] as const) {
            const thin = rgb(variables["--color-primary-ink"]).map((ink, index) => paper[index] + (ink - paper[index]) * Number(variables[share])) as [number, number, number];
            expect(contrastRatio(thin, paper), `${color} ${share} on ${name} ${mode}`).toBeGreaterThanOrEqual(ratio);
          }
        }
      }
    }
  });

  it("has the ground of the stylesheet, and every state can be read on everything that lies on it", () => {
    for (const mode of ["light", "dark"] as const) {
      expect(token("color-bg", mode)).toEqual(fromHex(MODE_BACKGROUND[mode]));
      // One color of each of the four sets of hues.
      for (const primary of [DEFAULT_THEME.primary, "#0f766e", "#b91c1c", "#6d28d9"]) {
        const surfaces = surfacesOf({ primary, mode });
        for (const name of ["color-bg", "color-slip"]) if (mode === "light" || name === "color-bg") expect(surfaces).toContainEqual(token(name, mode));
        for (const ink of ["text", "success", "warning", "danger"]) {
          for (const surface of surfaces) expect(contrastRatio(token(`color-${ink}`, mode), surface), `${ink} on ${surface.join(" ")} ${mode}`).toBeGreaterThanOrEqual(4.5);
        }
      }
    }
  });

  it("gives every ink a set of three hues that dark text can be read on", () => {
    const surface = readFileSync("app/living-surface.css", "utf8");
    // The stylesheet has the set of our own ink.
    for (const [name, value] of Object.entries(surfaceSet(DEFAULT_THEME.primary))) expect(surface).toContain(`--${name}: ${value};`);
    const sets = new Set<string>();
    for (let hue = 0; hue < 360; hue += 15) {
      const channel = (n: number) => Math.round((0.5 - 0.4 * Math.max(-1, Math.min(((n + hue / 30) % 12) - 3, 9 - ((n + hue / 30) % 12), 1))) * 255);
      const primary = `#${[channel(0), channel(8), channel(4)].map((value) => value.toString(16).padStart(2, "0")).join("")}`;
      const { c1, c2, c3, ink } = surfaceSet(primary);
      sets.add(c2);
      for (const color of [c1, c2, c3]) expect(contrastRatio(fromHex(ink), fromHex(color)), `${ink} on ${color}`).toBeGreaterThanOrEqual(4.5);
    }
    expect(sets.size).toBe(4);
    expect(surfaceSet("#808080")).toEqual(surfaceSet(DEFAULT_THEME.primary));
    expect(themeVariables({ primary: "#10b981", mode: "dark" })).toMatchObject({ "--c2": "#4fd6a0", "--glow": "79 214 160", "--on": "#0b2a2a", "--ink": "#f3f4ff" });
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
