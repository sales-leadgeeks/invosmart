import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { logger } from "@/lib/logger";
import { takesOnlinePayments, warnAboutPaymentConfig } from "@/lib/payments/workspaces";

const allow = (value?: string) => vi.stubEnv("ONLINE_PAYMENT_WORKSPACE_IDS", value);

afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe("takesOnlinePayments", () => {
  it.each([undefined, "", " , "])("allows nobody when the list is %j", (list) => {
    allow(list);
    expect(takesOnlinePayments("own")).toBe(false);
    expect(takesOnlinePayments(null)).toBe(false);
  });

  it("allows the listed workspaces, and only by their whole id", () => {
    allow(" own , second");
    expect(["own", "second", "ow", "own2", "OWN", "", null].filter(takesOnlinePayments)).toEqual(["own", "second"]);
  });

  it("allows every workspace with an asterisk, but does not read it as a pattern", () => {
    allow("*");
    expect(takesOnlinePayments("anyone")).toBe(true);
    allow("own*");
    expect(takesOnlinePayments("own1")).toBe(false);
  });
});

describe("warnAboutPaymentConfig", () => {
  const warn = vi.fn();
  beforeEach(() => {
    warn.mockReset();
    vi.spyOn(logger, "warn").mockImplementation(warn);
    vi.stubEnv("STRIPE_SECRET_KEY", "");
    vi.stubEnv("MIDTRANS_SERVER_KEY", "SB-Mid-server-secret");
    allow("");
  });

  it("says that keys without a workspace do nothing, and never the key", () => {
    warnAboutPaymentConfig();
    expect(warn).toHaveBeenCalledOnce();
    expect(JSON.stringify(warn.mock.calls)).not.toContain("SB-Mid-server-secret");
  });

  it("is silent when the setup is complete, or when no provider is used", () => {
    allow("own");
    warnAboutPaymentConfig();
    allow("");
    vi.stubEnv("MIDTRANS_SERVER_KEY", "");
    warnAboutPaymentConfig();
    expect(warn).not.toHaveBeenCalled();
  });
});
