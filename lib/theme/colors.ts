/**
 * Theme colors. A person picks a brand color and a mode; everything that has to
 * stay readable is derived here, so any choice keeps WCAG AA contrast.
 * Pure: the server renders the variables on <html>, the client updates them.
 */
export type ThemeMode = "light" | "dark";
export type ThemeShape = { primary: string; mode: ThemeMode };

/** The blue that forms are printed in. */
export const DEFAULT_THEME: ThemeShape = { primary: "#1b45ae", mode: "light" };
export const THEME_COOKIE = "invosmart.theme";

/**
 * What text can be printed on: the four papers, and the slips that lie on top.
 * The same values are in app/globals.css; a test compares them.
 */
export const PAPERS: Record<ThemeMode, Record<"original" | "copy" | "books" | "office" | "slip", string>> = {
  light: { original: "#ffffff", copy: "#fbdfe4", books: "#fbeeb4", office: "#d9ead9", slip: "#ffffff" },
  dark: { original: "#141c36", copy: "#331b2b", books: "#2e2810", office: "#142b1f", slip: "#212c50" },
};

/** The page before anything is known about it, also the color of the browser. */
export const MODE_BACKGROUND: Record<ThemeMode, string> = { dark: PAPERS.dark.original, light: PAPERS.light.original };

type Rgb = [number, number, number];

const HEX = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/i;

/** A complete hex color. Three digits do not count, so a form can tell "#abc" on its way to "#abcdef" apart. */
export const isHexColor = (value: string): boolean => /^#[0-9a-f]{6}$/i.test(value.trim());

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
const BLACK: Rgb = [20, 24, 43];

type Step = (color: Rgb, amount: number) => Rgb;

const darken: Step = (color, amount) => mix(color, BLACK, amount);

/** Lighter with the same hue and strength. Mixing in white would turn a blue ink gray. */
const lighten: Step = (color, amount) => {
  const [max, min] = [Math.max(...color) / 255, Math.min(...color) / 255];
  const lightness = (max + min) / 2;
  const target = lightness + (1 - lightness) * amount;
  const chroma = max - min;
  const saturation = chroma === 0 ? 0 : chroma / (1 - Math.abs(2 * lightness - 1));
  const next = saturation * (1 - Math.abs(2 * target - 1));
  return color.map((channel) => Math.round((target + (chroma === 0 ? 0 : ((channel / 255 - lightness) / chroma) * next)) * 255)) as Rgb;
};

/** Takes steps until the color has `ratio` contrast with every background. */
const ensureContrast = (color: Rgb, backgrounds: Rgb[], step: Step, ratio: number): Rgb => {
  let candidate = color;
  for (let count = 0; count <= 40; count += 1) {
    candidate = step(color, count / 40);
    if (backgrounds.every((background) => contrastRatio(candidate, background) >= ratio)) break;
  }
  return candidate;
};

/** The least ink, from `share` up, that has `ratio` contrast with every paper it is printed on. */
const thinInk = (ink: Rgb, papers: Rgb[], share: number, ratio: number): number => {
  for (let percent = Math.round(share * 100); percent < 100; percent += 1) {
    if (papers.every((paper) => contrastRatio(mix(paper, ink, percent / 100), paper) >= ratio)) return percent / 100;
  }
  return 1;
};

/** CSS variables as space-separated channels, for `rgb(var(--x) / alpha)`. */
export const themeVariables = ({ primary, mode }: ThemeShape): Record<string, string> => {
  const channels = (rgb: Rgb) => rgb.join(" ");
  const primaryRgb = toRgb(primary);
  const papers = Object.values(PAPERS[mode]).map(toRgb);
  // AA is 4.5. Thin light writing on dark paper needs more to be as easy to read.
  const ink = mode === "dark" ? ensureContrast(primaryRgb, papers, lighten, 7) : ensureContrast(primaryRgb, papers, darken, 4.6);
  // Filled buttons. On dark paper the ink itself is light, so it is the fill. On
  // light paper: the color as it is, with black or white text; when neither
  // reaches AA, a darker one with white text.
  const onPrimary = contrastRatio(primaryRgb, BLACK) >= 4.5 ? BLACK : WHITE;
  const [fill, onFill] = mode === "dark" ? [ink, toRgb(PAPERS.dark.original)] : [onPrimary === WHITE ? ensureContrast(primaryRgb, [WHITE], darken, 4.6) : primaryRgb, onPrimary];
  return {
    "--color-primary": channels(primaryRgb),
    "--color-primary-fill": channels(fill),
    "--color-on-primary": channels(onFill),
    "--color-primary-ink": channels(ink),
    // The edge of a control needs 3:1 to be found, and an example inside it 4.5:1 to be read.
    "--share-edge": String(thinInk(ink, papers, 0.65, 3.1)),
    "--share-example": String(thinInk(ink, papers, 0.75, 4.6)),
  };
};

export const serializeTheme = ({ primary, mode }: ThemeShape): string => `${mode}.${primary.slice(1)}`;

export const parseTheme = (value: string | null | undefined): ThemeShape => {
  const [mode, primary] = (value ?? "").split(".");
  return {
    mode: mode === "light" || mode === "dark" ? mode : DEFAULT_THEME.mode,
    primary: normalizeHex(primary, DEFAULT_THEME.primary),
  };
};
