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
          { key: "Permissions-Policy", value: "geolocation=()" },
          {
            key: "Content-Security-Policy",
            value: buildContentSecurityPolicy(),
          },
        ],
      },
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
