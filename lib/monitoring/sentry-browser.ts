import { sentryPrivacy } from "@/lib/monitoring/sentry-privacy";
import { RELEASE_TAG } from "@/lib/release";

type Sentry = typeof import("@sentry/nextjs");

/** Both variables are replaced at build time, so they must be written out in full. */
export const isSentryOn = process.env.NEXT_PUBLIC_ENABLE_TELEMETRY !== "false" && Boolean(process.env.NEXT_PUBLIC_SENTRY_DSN);

let sdk: Promise<Sentry> | undefined;

/**
 * Sentry in the browser, or nothing when it is not configured. The SDK is a
 * third of the JavaScript of a page, so it is a separate file that is loaded
 * after the page works, and never without a DSN.
 */
export const loadSentry = (): Promise<Sentry> | undefined => {
  if (!isSentryOn) return undefined;
  sdk ??= import("@sentry/nextjs").then((sentry) => {
    sentry.init({
      dsn: process.env.NEXT_PUBLIC_SENTRY_DSN,
      release: RELEASE_TAG,
      environment: process.env.NEXT_PUBLIC_SENTRY_ENV ?? process.env.NODE_ENV,
      tracesSampleRate: 0.1,
      ...sentryPrivacy,
    });
    return sentry;
  });
  return sdk;
};
