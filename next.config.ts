import type { NextConfig } from "next";
import { withSentryConfig } from "@sentry/nextjs/config";
import { buildContentSecurityPolicy } from "./lib/security/csp";

/** Pages opened from a signed or one-time link; see SECURITY.md. */
const SIGNED_LINK_PATHS = [
  "/share/:path*",
  "/receipts/:path*",
  "/auth/:path*",
  "/app/workspace-invitations/:path*",
];

const nextConfig: NextConfig = {
  eslint: {
    // Skip ESLint during `next build`. Tests and development still run linting.
    ignoreDuringBuilds: true,
  },
  compress: true,
  // Next streams the description and link preview into the body for clients it
  // does not know as crawlers. Ours are ready at once, so everyone gets them in the head.
  htmlLimitedBots: /.*/,
  images: {
    formats: ["image/avif", "image/webp"],
  },
  async redirects() {
    return [{ source: "/app/dashboard/insight", destination: "/app/reports", permanent: true }];
  },
  async headers() {
    return [
      {
        source: "/(.*)",
        headers: [
          { key: "X-Frame-Options", value: "DENY" },
          { key: "X-Content-Type-Options", value: "nosniff" },
          {
            key: "Referrer-Policy",
            value: "strict-origin-when-cross-origin",
          },
          { key: "Permissions-Policy", value: "camera=(), geolocation=(), microphone=(), usb=()" },
          // Payment windows opened from a page keep working; other sites get no handle on ours.
          { key: "Cross-Origin-Opener-Policy", value: "same-origin-allow-popups" },
          ...(process.env.NODE_ENV === "production"
            ? [{ key: "Strict-Transport-Security", value: "max-age=63072000" }]
            : []),
        ],
      },
      // Pages get theirs, with a nonce, from middleware.ts, and /offline.html sets
      // its own. These run no scripts.
      ...["/api/:path*", "/:file((?!offline\\.html$)[^/]+\\.[a-z0-9]+)"].map((source) => ({
        source,
        headers: [{ key: "Content-Security-Policy", value: buildContentSecurityPolicy(null) }],
      })),
      {
        source: "/_next/static/(.*)",
        headers: [
          {
            key: "Cache-Control",
            value: "public, max-age=31536000, immutable",
          },
        ],
      },
      {
        source: "/_next/image",
        headers: [
          {
            key: "Cache-Control",
            value: "public, max-age=31536000, immutable",
          },
        ],
      },
      {
        // No fingerprint in the name, so a changed image shows up within a day.
        source: "/:folder(icons|og)/:file*",
        headers: [{ key: "Cache-Control", value: "public, max-age=86400" }],
      },
      {
        source: "/api/:path*",
        headers: [{ key: "X-Robots-Tag", value: "noindex, nofollow" }],
      },
      // Later entries win. These addresses carry a token that opens a document,
      // joins a workspace or resets a password.
      ...SIGNED_LINK_PATHS.map((source) => ({
        source,
        headers: [{ key: "Referrer-Policy", value: "no-referrer" }],
      })),
    ];
  },
};

export default withSentryConfig(nextConfig, { silent: true });
