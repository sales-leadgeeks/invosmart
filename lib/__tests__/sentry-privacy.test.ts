import { describe, expect, it } from "vitest";

import { sentryPrivacy } from "@/lib/monitoring/sentry-privacy";

type SentryEvent = Parameters<typeof sentryPrivacy.beforeSend>[0];

const clean = async (type: string, value: string) => {
  const event = await sentryPrivacy.beforeSend({ type: undefined, exception: { values: [{ type, value }] } } as SentryEvent, {});
  return event?.exception?.values?.[0].value;
};

describe("Sentry privacy options", () => {
  it("collects no request, query or user data", () => {
    expect(sentryPrivacy.dataCollection).toMatchObject({
      userInfo: false,
      cookies: false,
      httpHeaders: { request: false, response: false },
      httpBodies: [],
      urlQueryParams: false,
      databaseQueryData: false,
      stackFrameVariables: false,
    });
  });

  it("cleans error messages before they are sent", async () => {
    expect(await clean("Error", "No answer for ari@example.com")).toBe("No answer for [email]");
    expect(await clean("PrismaClientValidationError", 'Invalid value "PT Rahasia"')).toBe("[redacted]");
  });
});
