import localFont from "next/font/local";

/** For the one word of a headline that is felt (components/ui/AccentTitle.tsx). Only pages with such a headline load it. */
export const serif = localFont({ src: "./instrument-serif-italic-latin.woff2", weight: "400", style: "italic", variable: "--font-accent", display: "swap" });
