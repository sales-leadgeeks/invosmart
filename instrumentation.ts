import * as Sentry from "@sentry/nextjs";
import type { Instrumentation } from "next";

import { warnAboutAdminConfig } from "./lib/devtools/access";
import { logger } from "./lib/logger";
import { warnAboutPaymentConfig } from "./lib/payments/workspaces";
import { REQUEST_ID_HEADER } from "./lib/request-id";

export async function register() {
  warnAboutAdminConfig();
  warnAboutPaymentConfig();
  await import("./sentry.server.config");
}

/** Reports errors thrown by server components, route handlers and middleware. */
export const onRequestError: Instrumentation.onRequestError = (error, request, context) => {
  logger.error("Unhandled request error", {
    error,
    requestId: request.headers[REQUEST_ID_HEADER],
    method: request.method,
    route: context.routePath,
  });
  Sentry.captureRequestError(error, request, context);
};
