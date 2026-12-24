import type { Config } from "tailwindcss";

const channels = (name: string) => `rgb(var(--color-${name}) / <alpha-value>)`;

/** Loaded by the @config line in app/globals.css. Tokens: docs/DESIGN.md. */
const config: Config = {
  theme: {
    extend: {
      colors: {
        // Brand
        primary: channels("primary"),
        accent: channels("accent"),
        "primary-fill": channels("primary-fill"),
        "on-primary": channels("on-primary"),
        "primary-ink": channels("primary-ink"),
        "accent-ink": channels("accent-ink"),
        // Neutrals
        bg: channels("bg"),
        surface: channels("surface"),
        raised: channels("raised"),
        text: channels("text"),
        muted: channels("muted"),
        line: channels("line"),
        overlay: channels("overlay"),
        // Status inks; use `/10` or `/15` for their backgrounds
        success: channels("success"),
        warning: channels("warning"),
        danger: channels("danger"),
        info: channels("info"),
        // Chart marks only, never text
        "series-1": channels("series-1"),
        "series-2": channels("series-2"),
      },
      fontFamily: {
        sans: ["var(--font-sans)", "Inter", "system-ui", "sans-serif"],
        mono: ["var(--font-mono)", "ui-monospace", "monospace"],
      },
    },
  },
};

export default config;
