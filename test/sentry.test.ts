// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";

afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe("sentry configuration", () => {
  const loadClient = async (env: Record<string, string>) => {
    vi.resetModules();
    for (const [name, value] of Object.entries(env)) vi.stubEnv(name, value);
    const sentry = await import("@sentry/nextjs");
    vi.mocked(sentry.init).mockClear();
    vi.mocked(sentry.captureException).mockClear();
    return { sentry, client: await import("../instrumentation-client") };
  };
  const ON = { NEXT_PUBLIC_ENABLE_TELEMETRY: "true", NEXT_PUBLIC_SENTRY_DSN: "https://public@sentry.example/1", NEXT_PUBLIC_APP_VERSION: "v1.0.0" };

  it("loads the browser SDK with the release tag, once the page has loaded", async () => {
    const { sentry } = await loadClient(ON);
    await vi.waitFor(() => expect(sentry.init).toHaveBeenCalledOnce());
    expect(sentry.init).toHaveBeenCalledWith(expect.objectContaining({ release: "invo-smart@v1.0.0", dsn: ON.NEXT_PUBLIC_SENTRY_DSN }));
  });

  it("reports errors that happened before the SDK was there", async () => {
    vi.spyOn(document, "readyState", "get").mockReturnValue("loading");
    const { sentry } = await loadClient(ON);
    const error = new Error("early");
    window.dispatchEvent(new ErrorEvent("error", { error }));
    expect(sentry.init).not.toHaveBeenCalled();
    window.dispatchEvent(new Event("load"));
    await vi.waitFor(() => expect(sentry.captureException).toHaveBeenCalledWith(error));
  });

  it.each([{ NEXT_PUBLIC_SENTRY_DSN: "" }, { NEXT_PUBLIC_ENABLE_TELEMETRY: "false" }])("never loads it with %o", async (off) => {
    const { sentry, client } = await loadClient({ ...ON, ...off });
    client.onRouterTransitionStart("/app", "push");
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(sentry.init).not.toHaveBeenCalled();
  });

  it("initializes server SDK with release tag", async () => {
    vi.resetModules();
    process.env.ENABLE_TELEMETRY = "true";
    process.env.SENTRY_DSN = "https://public@sentry.example/1";
    process.env.NEXT_PUBLIC_APP_VERSION = "v1.0.0";

  const sentry = (await import("@sentry/nextjs")) as unknown as { init?: { mockClear?: () => void }; captureException?: unknown };
  (sentry.init as unknown as { mockClear?: () => void })?.mockClear?.();

    await import("../sentry.server.config");

    expect(sentry.init).toHaveBeenCalledWith(
      expect.objectContaining({
        release: "invo-smart@v1.0.0",
      }),
    );
  });
});
