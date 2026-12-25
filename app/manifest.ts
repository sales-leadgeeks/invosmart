import type { MetadataRoute } from "next";

import { getI18n } from "@/lib/i18n/server";
import { MODE_BACKGROUND } from "@/lib/theme/colors";

export default async function manifest(): Promise<MetadataRoute.Manifest> {
  const { t, locale } = await getI18n();
  const icon = (size: 192 | 512, purpose: "any" | "maskable") => ({
    src: `/icons/icon-${purpose === "maskable" ? "maskable-" : ""}${size}.png`,
    sizes: `${size}x${size}`,
    type: "image/png",
    purpose,
  });
  return {
    id: "/app/dashboard",
    name: "InvoSmart",
    short_name: "InvoSmart",
    description: t("meta.description"),
    lang: locale,
    start_url: "/app/dashboard",
    scope: "/",
    display: "standalone",
    background_color: MODE_BACKGROUND.light,
    theme_color: MODE_BACKGROUND.light,
    categories: ["finance", "business"],
    icons: [icon(192, "any"), icon(512, "any"), icon(192, "maskable"), icon(512, "maskable")],
    shortcuts: [
      { name: t("pwa.shortcutNewInvoice"), url: "/app/invoices/new" },
      { name: t("pwa.shortcutInvoices"), url: "/app/invoices" },
    ],
  };
}
