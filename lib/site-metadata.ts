import type { Metadata } from "next";

import type { Locale } from "@/lib/i18n/core";

/** Pages for visitors: indexed and listed in the sitemap. Everything else is private or signed. */
export const PUBLIC_PATHS = ["/", "/auth/login", "/auth/register", "/privacy", "/terms"] as const;

type PreviewInput = { title: string; description: string; locale: Locale };

/** What a chat app or social network shows for a link. Images: scripts/generate-brand-images.mjs. */
export const linkPreview = ({ title, description, locale }: PreviewInput): Pick<Metadata, "openGraph" | "twitter"> => {
  const images = [{ url: `/og/${locale}.png`, width: 1200, height: 630, alt: "InvoSmart" }];
  return {
    openGraph: { title, description, siteName: "InvoSmart", locale: locale === "id" ? "id_ID" : "en_US", type: "website", images },
    twitter: { card: "summary_large_image", title, description, images },
  };
};

type PublicPageInput = PreviewInput & { path: (typeof PUBLIC_PATHS)[number] };

/**
 * Metadata of an indexed page. There is no hreflang: both languages share one
 * URL and the reader's cookie or browser decides.
 */
export const publicPageMetadata = ({ path, ...text }: PublicPageInput): Metadata => ({
  description: text.description,
  alternates: { canonical: path },
  robots: { index: true, follow: true },
  ...linkPreview(text),
});
