import type { captureRouterTransitionStart } from "@sentry/nextjs";

import { isSentryOn, loadSentry } from "./lib/monitoring/sentry-browser";

type RouterTransition = Parameters<typeof captureRouterTransitionStart>;

let sentry: ReturnType<typeof loadSentry>;

if (isSentryOn) {
  // Errors from before the SDK is there are kept and reported once it is.
  const early: unknown[] = [];
  const onError = (event: ErrorEvent) => early.push(event.error ?? event.message);
  const onRejection = (event: PromiseRejectionEvent) => early.push(event.reason);
  window.addEventListener("error", onError);
  window.addEventListener("unhandledrejection", onRejection);

  const start = () => {
    sentry = loadSentry();
    void sentry
      ?.then(({ captureException }) => {
        window.removeEventListener("error", onError);
        window.removeEventListener("unhandledrejection", onRejection);
        for (const error of early) captureException(error);
      })
      // Blocked by the network or an extension; the page does not need it.
      .catch(() => undefined);
  };
  if (document.readyState === "complete") start();
  else window.addEventListener("load", start, { once: true });
}

export const onRouterTransitionStart = (...transition: RouterTransition): void => {
  void sentry?.then(({ captureRouterTransitionStart }) => captureRouterTransitionStart(...transition)).catch(() => undefined);
};
