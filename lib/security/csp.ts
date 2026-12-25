/**
 * Content-Security-Policy builder. Imported by the middleware, so only Web
 * Platform APIs.
 *
 * Pages get a fresh nonce per request (middleware.ts); Next puts it on its own
 * scripts. `'strict-dynamic'` lets those scripts load others, which is how
 * snap.js and PostHog's extensions arrive. Browsers that know it ignore the
 * host list in script-src; older ones fall back to that list.
 *
 * Midtrans Snap hosts are selected the same way InvoiceDetailClient picks the
 * snap.js URL: a client key starting with "SB-Mid" means sandbox, anything
 * else (including unset) means production. This keeps sandbox hosts out of
 * production policies.
 *
 * Sources for the Midtrans entries:
 * - snap.js is loaded from https://app[.sandbox].midtrans.com/snap/snap.js
 *   (https://docs.midtrans.com/reference/snap-js)
 * - The script itself only creates an iframe pointing at
 *   <app host>/snap/v4/popup and does no fetch/XHR from the merchant page,
 *   so script-src and frame-src are the directives that matter.
 * - Midtrans asks merchants that use a CSP to whitelist *.midtrans.com and
 *   *.veritrans.co.id (plus mixpanel/google-analytics/cloudfront):
 *   https://docs.midtrans.com/docs/snap-advanced-feature
 *   Those extra hosts are used inside the Snap iframe's own document, which
 *   is governed by its own policy, so they are intentionally not added here.
 */

const SANDBOX_KEY_PREFIX = "SB-Mid";

export type MidtransEnvironment = "sandbox" | "production";

/** Works for client and server keys: both start with SB-Mid in the sandbox. */
export function getMidtransEnvironment(
  key: string | undefined
): MidtransEnvironment {
  return key?.startsWith(SANDBOX_KEY_PREFIX) ? "sandbox" : "production";
}

export interface MidtransCspHosts {
  /** Origin that serves snap.js. */
  script: string[];
  /** Origins the Snap iframe may be loaded from / navigate to. */
  frame: string[];
}

export function getMidtransCspHosts(
  environment: MidtransEnvironment
): MidtransCspHosts {
  if (environment === "sandbox") {
    return {
      script: ["https://app.sandbox.midtrans.com"],
      frame: ["https://app.sandbox.midtrans.com"],
    };
  }
  return {
    script: ["https://app.midtrans.com"],
    frame: ["https://app.midtrans.com"],
  };
}

/**
 * URL of snap.js for the environment implied by the client key. Shared by the
 * invoice page and the CSP so the loaded script and the allowed host cannot
 * drift apart.
 */
export function getSnapScriptUrl(clientKey: string | undefined): string {
  const [scriptOrigin] = getMidtransCspHosts(
    getMidtransEnvironment(clientKey)
  ).script;
  return `${scriptOrigin}/snap/snap.js`;
}

type Env = Record<string, string | undefined>;

const originOf = (url: string | undefined): string | null => {
  try {
    return url ? new URL(url).origin : null;
  } catch {
    return null;
  }
};

/** Where posthog-js sends events and loads its extensions from; nothing without a key. */
const getPosthogHosts = (env: Env): string[] => {
  if (!env.NEXT_PUBLIC_POSTHOG_KEY) return [];
  const origin = originOf(env.NEXT_PUBLIC_POSTHOG_HOST || "https://app.posthog.com");
  if (!origin) return [];
  // PostHog Cloud answers on region hosts such as us.i. and us-assets.i.posthog.com.
  return origin.endsWith(".posthog.com") ? [origin, "https://*.i.posthog.com"] : [origin];
};

/**
 * Next replaces public variables at build time, but only where the full
 * expression is written out, and the middleware has no other access to them.
 */
const publicEnv = (): Env => ({
  NODE_ENV: process.env.NODE_ENV,
  NEXT_PUBLIC_MIDTRANS_CLIENT_KEY: process.env.NEXT_PUBLIC_MIDTRANS_CLIENT_KEY,
  NEXT_PUBLIC_POSTHOG_KEY: process.env.NEXT_PUBLIC_POSTHOG_KEY,
  NEXT_PUBLIC_POSTHOG_HOST: process.env.NEXT_PUBLIC_POSTHOG_HOST,
  NEXT_PUBLIC_SENTRY_DSN: process.env.NEXT_PUBLIC_SENTRY_DSN,
});

/** The policy of a page, or, without a nonce, of an answer that runs no scripts (API, static files). */
export function buildContentSecurityPolicy(nonce: string | null, env: Env = publicEnv()): string {
  const midtrans = getMidtransCspHosts(getMidtransEnvironment(env.NEXT_PUBLIC_MIDTRANS_CLIENT_KEY));
  const posthog = getPosthogHosts(env);
  const sentry = originOf(env.NEXT_PUBLIC_SENTRY_DSN);
  const scripts = nonce
    ? [
        "'self'",
        `'nonce-${nonce}'`,
        "'strict-dynamic'",
        // React's development tools compile code at run time; production never does.
        ...(env.NODE_ENV === "development" ? ["'unsafe-eval'"] : []),
        ...posthog,
        ...midtrans.script,
      ]
    : ["'none'"];

  return [
    ["default-src", "'self'"],
    ["script-src", ...scripts],
    // React writes style attributes, and chart and dialog libraries add style elements.
    ["style-src", "'self'", "'unsafe-inline'"],
    ["img-src", "'self'", "data:", "blob:", "https:"],
    ["font-src", "'self'", "data:"],
    ["connect-src", "'self'", ...posthog, ...(sentry ? [sentry] : [])],
    ["worker-src", "'self'"],
    ["frame-src", "'self'", ...midtrans.frame],
    ["frame-ancestors", "'none'"],
    ["form-action", "'self'"],
    ["base-uri", "'self'"],
    ["object-src", "'none'"],
    ["upgrade-insecure-requests"],
  ]
    .map((directive) => directive.join(" "))
    .join("; ");
}

/** 128 random bits, base64. */
export const createNonce = (): string => btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(16))));
