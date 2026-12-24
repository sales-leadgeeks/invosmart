import type { CaptureResult } from "posthog-js";

import { redactUrl } from "@/lib/redact";

type TelemetryProperties = Record<string, unknown> | undefined;

type PosthogClient = {
  init?: (key: string, options?: Record<string, unknown>) => void;
  capture?: (event: string, props?: TelemetryProperties) => void;
  flush?: () => void;
  reset?: () => void;
  get_distinct_id?: () => string | undefined;
};

type PosthogModule = { default?: PosthogClient } & PosthogClient;

type NodeRequire = (id: string) => unknown;

const telemetryHost = process.env.NEXT_PUBLIC_POSTHOG_HOST ?? "https://app.posthog.com";

const isTelemetryEnabled = () =>
  process.env.NEXT_PUBLIC_ENABLE_TELEMETRY !== "false" &&
  Boolean(process.env.NEXT_PUBLIC_POSTHOG_KEY);

let initialized = false;
let key: string | null = null;
let posthogClient: PosthogClient | null = null;

const loadPosthogModule = (): PosthogModule | Promise<PosthogModule> => {
  const globalClient = (globalThis as { __POSTHOG_CLIENT__?: PosthogModule })
    .__POSTHOG_CLIENT__;
  if (globalClient) {
    return globalClient;
  }

  if (process.env.NODE_ENV === "test") {
    try {
      const maybeRequire: NodeRequire | undefined =
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        (globalThis as any)?.require;
      if (maybeRequire) {
        return maybeRequire("posthog-js") as PosthogModule;
      }
      // Skip dynamic require in test mode if not available
      // Fall back to dynamic import
    } catch {
      // fall back to dynamic import
    }
  }

  return import("posthog-js");
};

const ADDRESS_KEY = /url|referrer|path|route/i;

const cleanAddresses = <T extends Record<string, unknown> | undefined>(properties: T): T =>
  properties &&
  (Object.fromEntries(
    Object.entries(properties).map(([key, value]) => [
      key,
      typeof value === "string" && ADDRESS_KEY.test(key) ? redactUrl(value) : value,
    ]),
  ) as T);

/** PostHog adds the page address to every event; on shared invoices it holds the token. */
export const withoutSignedLinks = (event: CaptureResult | null): CaptureResult | null =>
  event && {
    ...event,
    properties: cleanAddresses(event.properties),
    $set: cleanAddresses(event.$set),
    $set_once: cleanAddresses(event.$set_once),
  };

// Lazy-initialize posthog so this module can be imported from server code
// without pulling client-only side-effects into the server bundle.
export function initTelemetry(): Promise<void> {
  if (initialized || !isTelemetryEnabled()) {
    return Promise.resolve();
  }

  key = process.env.NEXT_PUBLIC_POSTHOG_KEY ?? null;
  if (!key) {
    return Promise.resolve();
  }

  const moduleResult = loadPosthogModule();

  const handleModule = (mod: PosthogModule) => {
    const client = mod.default ?? mod;
    if (!client?.init) {
      posthogClient = null;
      initialized = false;
      return;
    }

    try {
      client.init(key as string, {
        api_host: telemetryHost,
        capture_pageview: false,
        capture_pageleave: true,
        persistence: "localStorage+cookie",
        // Only the events the app names. Clicks, recordings and page errors would
        // carry client names and amounts, so project settings cannot turn them on.
        autocapture: false,
        rageclick: false,
        capture_dead_clicks: false,
        capture_heatmaps: false,
        capture_exceptions: false,
        disable_session_recording: true,
        disable_surveys: true,
        disable_external_dependency_loading: true,
        before_send: withoutSignedLinks,
      });
      posthogClient = client;
      initialized = true;
    } catch {
      posthogClient = null;
      initialized = false;
    }
  };

  if (moduleResult instanceof Promise) {
    return moduleResult
      .then((mod) => {
        handleModule(mod);
      })
      .catch(() => {
        posthogClient = null;
        initialized = false;
      });
  }

  handleModule(moduleResult);
  return Promise.resolve();
}

export async function trackEvent(name: string, props?: TelemetryProperties) {
  if (!isTelemetryEnabled()) return;

  if (!initialized) {
    await initTelemetry();
  }

  if (!initialized || !posthogClient) return;

  posthogClient.capture?.(name, props);
}

export async function flushTelemetry() {
  if (!initialized || !posthogClient) return;

  const maybeFlush = posthogClient.flush;
  if (typeof maybeFlush === "function") {
    try {
      maybeFlush();
    } catch {
      // ignore
    }
  }
}

export function telemetryStatus() {
  return { initialized, enabled: isTelemetryEnabled(), key } as const;
}

export function getTelemetryDistinctId() {
  if (!initialized || !posthogClient) return null;

  try {
    return posthogClient.get_distinct_id?.() ?? null;
  } catch {
    return null;
  }
}

export async function __resetTelemetryForTests() {
  initialized = false;
  key = null;

  if (!posthogClient) return;

  try {
    posthogClient.reset?.();
  } catch {
    // ignore
  }

  posthogClient = null;
}
