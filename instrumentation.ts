import * as Sentry from "@sentry/nextjs";

import { warnAboutAdminConfig } from "./lib/devtools/access";

export async function register() {
  warnAboutAdminConfig();
  await import("./sentry.server.config");
}

/** Reports errors thrown by server components, route handlers and middleware. */
export const onRequestError = Sentry.captureRequestError;
