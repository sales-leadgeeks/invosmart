import type { MetadataRoute } from "next";

import { appUrl } from "@/lib/app-url";
import { isRegistrationOpen } from "@/lib/auth/registration";
import { PUBLIC_PATHS } from "@/lib/site-metadata";

/** The address of the deployment is only known when it runs. */
export const dynamic = "force-dynamic";

export default function sitemap(): MetadataRoute.Sitemap {
  return PUBLIC_PATHS.filter((path) => path !== "/auth/register" || isRegistrationOpen()).map((path) => ({ url: appUrl(path) }));
}
