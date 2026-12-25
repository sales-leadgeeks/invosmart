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

/** The ground below everything (app/living-surface.css), also the color of the browser. */
export const MODE_BACKGROUND: Record<ThemeMode, string> = { dark: "#090812", light: "#fffbf8" };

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

/** Three neighbouring hues around a brand color, bright enough for dark text (app/living-surface.css). */
type SurfaceSet = { c1: string; c2: string; c3: string; ink: string; tint: string };

const SURFACE_SETS = {
  blue: { c1: "#6fe0ff", c2: "#5b9bff", c3: "#a99bff", ink: "#0d1636", tint: "24 44 120" },
  green: { c1: "#d8f26a", c2: "#4fd6a0", c3: "#5cc3f0", ink: "#0b2a2a", tint: "10 70 80" },
  red: { c1: "#ffb057", c2: "#ff6b7d", c3: "#9d8bff", ink: "#1a1230", tint: "74 48 120" },
  violet: { c1: "#7fc0ff", c2: "#a98bff", c3: "#ff9fd8", ink: "#170f36", tint: "56 30 120" },
} as const satisfies Record<string, SurfaceSet>;

/** The set whose middle color is nearest to the ink somebody picked. A gray has no hue, so it gets ours. */
export const surfaceSet = (primary: string): SurfaceSet => {
  const [r, g, b] = toRgb(primary);
  const [max, chroma] = [Math.max(r, g, b), Math.max(r, g, b) - Math.min(r, g, b)];
  if (chroma < 24) return SURFACE_SETS.blue;
  const hue = (60 * (max === r ? (g - b) / chroma : max === g ? (b - r) / chroma + 2 : (r - g) / chroma + 4) + 360) % 360;
  return hue < 62 || hue >= 325 ? SURFACE_SETS.red : hue < 185 ? SURFACE_SETS.green : hue < 245 ? SURFACE_SETS.blue : SURFACE_SETS.violet;
};

/**
 * What text without a card of its own color can lie on: the ground, where each
 * of its lights is strongest, the cards and wells on it, and the pink and the
 * yellow sheet of the landing page. The shares are
 * those of app/living-surface.css and app/living-surface.theme.css.
 */
export const surfacesOf = ({ primary, mode }: ThemeShape): Rgb[] => {
  const { c1, c2, c3 } = surfaceSet(primary);
  const lit = (base: string, color: string, share: number) => mix(toRgb(base), toRgb(color), share);
  if (mode === "light") {
    const ground = MODE_BACKGROUND.light;
    return [toRgb(ground), lit(ground, c1, 0.3), lit(ground, c2, 0.26), lit(ground, c3, 0.3), WHITE, lit("#ffffff", c3, 0.09), toRgb("#fbd9e1"), toRgb("#fbeaae")];
  }
  const ground = MODE_BACKGROUND.dark;
  const cards = [lit("#1c1630", c2, 0.24), lit("#0b0815", c3, 0.26)];
  return [toRgb(ground), lit(ground, c1, 0.18), lit(ground, c2, 0.3), lit(ground, c3, 0.26), ...cards, ...cards.map((card) => mix(card, WHITE, 0.05)), toRgb("#4b2539"), toRgb("#453b16")];
};

const surfaceVariables = ({ primary, mode }: ThemeShape): Record<string, string> => {
  const { c1, c2, c3, ink, tint } = surfaceSet(primary);
  return { "--c1": c1, "--c2": c2, "--c3": c3, "--glow": toRgb(c2).join(" "), "--tint": tint, "--on": ink, "--ink": mode === "dark" ? "#f3f4ff" : ink };
};

/** CSS variables as space-separated channels, for `rgb(var(--x) / alpha)`. */
export const themeVariables = (theme: ThemeShape): Record<string, string> => {
  const { primary, mode } = theme;
  const channels = (rgb: Rgb) => rgb.join(" ");
  const primaryRgb = toRgb(primary);
  const papers = surfacesOf(theme);
  // AA is 4.5. Thin light writing on a dark ground needs more to be as easy to read.
  const ink = mode === "dark" ? ensureContrast(primaryRgb, papers, lighten, 7) : ensureContrast(primaryRgb, papers, darken, 5.2);
  // Filled buttons. On a dark ground the ink itself is light, so it is the fill. On
  // a light one: the color as it is, with black or white text; when neither
  // reaches AA, a darker one with white text.
  const onPrimary = contrastRatio(primaryRgb, BLACK) >= 4.5 ? BLACK : WHITE;
  const [fill, onFill] = mode === "dark" ? [ink, toRgb("#0d1636")] : [onPrimary === WHITE ? ensureContrast(primaryRgb, [WHITE], darken, 4.6) : primaryRgb, onPrimary];
  return {
    ...surfaceVariables(theme),
    "--color-primary": channels(primaryRgb),
    "--color-primary-fill": channels(fill),
    "--color-on-primary": channels(onFill),
    "--color-primary-ink": channels(ink),
    // The edge of a control needs 3:1 to be found, and an example inside it 4.5:1 to be read.
    "--share-edge": String(thinInk(ink, papers, 0.4, 3.1)),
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
