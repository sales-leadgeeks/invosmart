import type * as Sentry from "@sentry/nextjs";

import { redactText } from "@/lib/redact";

type SentryOptions = NonNullable<Parameters<typeof Sentry.init>[0]>;
type DataCollection = NonNullable<SentryOptions["dataCollection"]>;
type BeforeSend = NonNullable<SentryOptions["beforeSend"]>;

/**
 * Sentry collects request bodies, headers, cookies, query strings, local
 * variables and SQL parameters unless told otherwise. Those hold passwords,
 * signed links and client data, so all of it stays off. Listing every key makes
 * the typecheck fail when an update adds a new category.
 */
const dataCollection = {
  userInfo: false,
  cookies: false,
  httpHeaders: { request: false, response: false },
  httpBodies: [],
  urlQueryParams: false,
  graphQL: { document: false, variables: false },
  genAI: { inputs: false, outputs: false },
  mcp: { inputs: false, outputs: false },
  databaseQueryData: false,
  queues: false,
  stackFrameVariables: false,
  frameContextLines: 5,
} satisfies Required<DataCollection>;

/** Error messages can quote query arguments or an address. */
const beforeSend: BeforeSend = (event) => {
  for (const exception of event.exception?.values ?? []) {
    if (!exception.value) continue;
    exception.value = exception.type?.startsWith("PrismaClient") ? "[redacted]" : redactText(exception.value);
  }
  return event;
};

export const sentryPrivacy = { dataCollection, beforeSend };
