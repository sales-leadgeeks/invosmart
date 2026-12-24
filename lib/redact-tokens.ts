/**
 * Removes `token=` values from every address inside `value`. Those tokens open
 * password resets, shared invoices and invitations, so analytics and error
 * reports must not carry them.
 */
export const redactTokens = <T>(value: T): T =>
  value === undefined ? value : (JSON.parse(JSON.stringify(value).replace(/(["?&]token=)[^&#"\\\s]+/g, "$1redacted")) as T);

/** Sentry options that apply it to errors and traces. */
export const sentryRedaction = {
  beforeSend: <Event extends { request?: unknown; breadcrumbs?: unknown }>(event: Event): Event => ({
    ...event,
    request: redactTokens(event.request),
    breadcrumbs: redactTokens(event.breadcrumbs),
  }),
  beforeSendSpan: <Span extends { name: string; attributes: unknown }>(span: Span): Span => ({
    ...span,
    name: redactTokens(span.name),
    attributes: redactTokens(span.attributes),
  }),
};
