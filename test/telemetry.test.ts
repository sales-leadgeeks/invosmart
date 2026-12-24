import { beforeEach, describe, expect, it } from "vitest";

import { __resetTelemetryForTests, initTelemetry, trackEvent, withoutSignedLinks } from "@/lib/telemetry";
import posthog from "posthog-js";

describe("client telemetry", () => {
  beforeEach(() => {
    __resetTelemetryForTests();
  (posthog.capture as unknown as { mockClear?: () => void })?.mockClear?.();
  (posthog.init as unknown as { mockClear?: () => void })?.mockClear?.();
    process.env.NEXT_PUBLIC_ENABLE_TELEMETRY = "true";
    process.env.NEXT_PUBLIC_POSTHOG_KEY = "phc_test";
  });

  it("initializes PostHog once and captures events", () => {
    initTelemetry();
  expect(posthog.init).toHaveBeenCalledWith("phc_test", expect.any(Object));

    trackEvent("invoice_created", { amount: 120_000 });
  expect(posthog.capture).toHaveBeenCalledWith("invoice_created", { amount: 120_000 });
  });

  it("does not capture when telemetry disabled", () => {
    process.env.NEXT_PUBLIC_ENABLE_TELEMETRY = "false";
    trackEvent("invoice_created");
  expect(posthog.capture).not.toHaveBeenCalled();
  });

  it("records only named events and keeps signed links out of them", () => {
    initTelemetry();
    expect(posthog.init).toHaveBeenCalledWith(
      "phc_test",
      expect.objectContaining({ autocapture: false, disable_session_recording: true, before_send: withoutSignedLinks }),
    );

    const token = "eyJpbnZvaWNlSWQiOiJpbnZfMSIsImV4cCI6MTc4NTg0OH0.c2lnbmF0dXJl";
    const cleaned = withoutSignedLinks({
      uuid: "1",
      event: "web_vital",
      properties: {
        token: "phc_test",
        value: 12,
        $current_url: `https://app.test/share/inv_1?token=${token}&action=pay`,
        $referrer: `https://app.test/portal/${token}/invoices`,
      },
      $set_once: { $initial_current_url: `https://app.test/receipts/r_1/verify?token=${token}` },
    });

    expect(cleaned?.properties).toEqual({
      token: "phc_test",
      value: 12,
      $current_url: "https://app.test/share/inv_1",
      $referrer: "https://app.test/portal/[redacted]/invoices",
    });
    expect(cleaned?.$set_once).toEqual({ $initial_current_url: "https://app.test/receipts/r_1/verify" });
  });
});
