/**
 * Theme colors. A person picks two brand colors and a mode; everything that has
 * to stay readable is derived here, so any choice keeps WCAG AA contrast.
 * Pure: the server renders the variables on <html>, the client updates them.
 */
export type ThemeMode = "light" | "dark";
export type ThemeShape = { primary: string; accent: string; mode: ThemeMode };

export const DEFAULT_THEME: ThemeShape = { primary: "#6366f1", accent: "#22d3ee", mode: "dark" };
export const THEME_COOKIE = "invosmart.theme";

/** Page background per mode, also the browser UI color. */
export const MODE_BACKGROUND: Record<ThemeMode, string> = { dark: "#0e1016", light: "#f8fafc" };

type Rgb = [number, number, number];

const HEX = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/i;

export const normalizeHex = (value: string | null | undefined, fallback: string): string => {
  const match = HEX.exec(value?.trim() ?? "");
  if (!match) return fallback;
  const hex = match[1].toLowerCase();
  return `#${hex.length === 3 ? [...hex].map((digit) => digit + digit).join("") : hex}`;
};

const toRgb = (hex: string): Rgb => [1, 3, 5].map((index) => Number.parseInt(hex.slice(index, index + 2), 16)) as Rgb;

const luminance = (rgb: Rgb): number => {
  const [r, g, b] = rgb.map((channel) => {
    const value = channel / 255;
    return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};

export const contrastRatio = (left: Rgb, right: Rgb): number => {
  const [light, dark] = [luminance(left), luminance(right)].sort((a, b) => b - a);
  return (light + 0.05) / (dark + 0.05);
};

const mix = (from: Rgb, to: Rgb, amount: number): Rgb =>
  from.map((channel, index) => Math.round(channel + (to[index] - channel) * amount)) as Rgb;

const WHITE: Rgb = [255, 255, 255];
const BLACK: Rgb = [15, 23, 42];

/** Moves `color` towards `target` until it has `ratio` contrast with `against`. */
const ensureContrast = (color: Rgb, against: Rgb, target: Rgb, ratio: number): Rgb => {
  for (let step = 0; step <= 20; step += 1) {
    const candidate = mix(color, target, step / 20);
    if (contrastRatio(candidate, against) >= ratio) return candidate;
  }
  return target;
};

const SURFACES: Record<ThemeMode, Rgb> = { dark: [31, 35, 45], light: [241, 245, 249] };

/** CSS variables as space-separated channels, for `rgb(var(--x) / alpha)`. */
export const themeVariables = ({ primary, accent, mode }: ThemeShape): Record<string, string> => {
  const channels = (rgb: Rgb) => rgb.join(" ");
  const primaryRgb = toRgb(primary);
  const accentRgb = toRgb(accent);
  const readable = mode === "dark" ? WHITE : BLACK;
  // Filled buttons: keep the brand color and pick black or white text; when
  // neither reaches AA, darken the fill for white text.
  const onPrimary = contrastRatio(primaryRgb, BLACK) >= 4.5 ? BLACK : WHITE;
  return {
    "--color-primary": channels(primaryRgb),
    "--color-accent": channels(accentRgb),
    "--color-primary-fill": channels(onPrimary === WHITE ? ensureContrast(primaryRgb, WHITE, BLACK, 4.6) : primaryRgb),
    "--color-on-primary": channels(onPrimary),
    "--color-primary-ink": channels(ensureContrast(primaryRgb, SURFACES[mode], readable, 4.6)),
    "--color-accent-ink": channels(ensureContrast(accentRgb, SURFACES[mode], readable, 4.6)),
  };
};

export const serializeTheme = ({ primary, accent, mode }: ThemeShape): string =>
  [mode, primary.slice(1), accent.slice(1)].join(".");

export const parseTheme = (value: string | null | undefined): ThemeShape => {
  const [mode, primary, accent] = (value ?? "").split(".");
  return {
    mode: mode === "light" ? "light" : "dark",
    primary: normalizeHex(primary, DEFAULT_THEME.primary),
    accent: normalizeHex(accent, DEFAULT_THEME.accent),
  };
};
