import type { MetadataRoute } from "next";

import { appUrl } from "@/lib/app-url";

/** The address of the deployment is only known when it runs. */
export const dynamic = "force-dynamic";

/**
 * Only areas behind a sign-in are blocked. Signed links and
 * pages behind emails stay reachable on purpose: a crawler has to load them to see their "noindex".
 */
export default function robots(): MetadataRoute.Robots {
  return {
    rules: { userAgent: "*", disallow: ["/api/", "/app/", "/devtools/"] },
    sitemap: appUrl("/sitemap.xml"),
  };
}
