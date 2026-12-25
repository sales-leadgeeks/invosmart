import type { Config } from "tailwindcss";

import { DURATION, EASING } from "./lib/motion/tokens";

const channels = (name: string) => `rgb(var(--color-${name}) / <alpha-value>)`;
/** The ink, thinner: rules and the edges of controls look the same on every paper. */
const thinInk = (share: number | string) => `rgb(var(--color-primary-ink) / calc(<alpha-value> * ${share}))`;

/** Loaded by the @config line in app/globals.css. Tokens: docs/DESIGN.md. */
const config: Config = {
  theme: {
    extend: {
      colors: {
        // Ink
        text: channels("text"),
        muted: channels("primary-ink"),
        "primary-ink": channels("primary-ink"),
        line: thinInk(0.34),
        edge: thinInk("var(--share-edge)"),
        example: thinInk("var(--share-example)"),
        overlay: channels("primary-ink"),
        // The one main action
        primary: channels("primary"),
        "primary-fill": channels("primary-fill"),
        "on-primary": channels("on-primary"),
        // Paper
        bg: channels("bg"),
        surface: channels("surface"),
        slip: channels("slip"),
        // Drawings (components/art)
        "art-paper": "rgb(from var(--art-paper) r g b / <alpha-value>)",
        // A state, always with its word
        success: channels("success"),
        warning: channels("warning"),
        danger: channels("danger"),
        info: channels("primary-ink"),
      },
      fontFamily: {
        sans: ["var(--font-sans)", "Arial", "sans-serif"],
        narrow: ["var(--font-narrow)", "Arial Narrow", "Arial", "sans-serif"],
        mono: ["var(--font-mono)", "ui-monospace", "monospace"],
      },
      fontSize: {
        xs: ["0.8125rem", { lineHeight: "1.4" }],
        sm: ["0.9375rem", { lineHeight: "1.5" }],
        base: ["1rem", { lineHeight: "1.5" }],
        lg: ["1.125rem", { lineHeight: "1.3" }],
        xl: ["1.375rem", { lineHeight: "1.2" }],
      },
      borderRadius: { DEFAULT: "2px", sm: "2px" },
      boxShadow: { slip: "0 1px 0 rgb(var(--color-shadow) / 0.12), 0 18px 40px -12px rgb(var(--color-shadow) / 0.32)" },
      transitionDuration: Object.fromEntries(Object.entries(DURATION).map(([name, ms]) => [name, `${ms}ms`])),
      transitionTimingFunction: { DEFAULT: EASING.out, ...EASING },
    },
  },
};

export default config;
