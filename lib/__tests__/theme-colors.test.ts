import { describe, expect, it } from "vitest";

import { contrastRatio, DEFAULT_THEME, normalizeHex, parseTheme, serializeTheme, themeVariables, type ThemeMode } from "@/lib/theme/colors";

const rgb = (channels: string) => channels.split(" ").map(Number) as [number, number, number];
const surfaces: Record<ThemeMode, [number, number, number]> = { dark: [31, 35, 45], light: [241, 245, 249] };

describe("theme colors", () => {
  it("keeps AA contrast for any brand color in both modes", () => {
    const channel = [0, 64, 128, 192, 255];
    for (const mode of ["dark", "light"] as const) {
      for (const r of channel) for (const g of channel) for (const b of channel) {
        const color = `#${[r, g, b].map((value) => value.toString(16).padStart(2, "0")).join("")}`;
        const variables = themeVariables({ primary: color, mode });
        const pair = (left: string, right: [number, number, number]) => contrastRatio(rgb(variables[left]), right);
        expect(pair("--color-primary-fill", rgb(variables["--color-on-primary"])), `${color} fill`).toBeGreaterThanOrEqual(4.5);
        expect(pair("--color-primary-ink", surfaces[mode]), `${color} ink ${mode}`).toBeGreaterThanOrEqual(4.5);
        const tint = surfaces[mode].map((base, index) => Math.round(base + ([r, g, b][index] - base) * 0.2)) as [number, number, number];
        expect(pair("--color-primary-ink", tint), `${color} ink on its tint ${mode}`).toBeGreaterThanOrEqual(4.5);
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
