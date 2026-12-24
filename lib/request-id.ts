/** Correlates a response, its log lines and the caller's own logs. Edge-safe. */
export const REQUEST_ID_HEADER = "x-request-id";

const WELL_FORMED = /^[\w-]{8,64}$/;

/** Keeps the id of a proxy in front of the app; anything unusual is replaced. */
export const resolveRequestId = (incoming: string | null | undefined): string =>
  incoming && WELL_FORMED.test(incoming) ? incoming : crypto.randomUUID();
