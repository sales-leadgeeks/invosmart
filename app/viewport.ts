import type { Viewport } from "next";

import { MODE_BACKGROUND } from "@/lib/theme/colors";

/** Zooming stays possible: capping maximumScale fails WCAG 1.4.4. */
export const baseViewport: Viewport = { width: "device-width", initialScale: 1, viewportFit: "cover" };

export const themeColor = MODE_BACKGROUND;
