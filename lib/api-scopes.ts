/** What a key may be allowed to do; one read and one write scope per resource. */
export const API_RESOURCES = ["invoices", "clients", "payments", "quotes", "templates", "recurring", "reminders"] as const;

export type ApiKeyScope = `${(typeof API_RESOURCES)[number]}:${"read" | "write"}`;

export const API_KEY_SCOPES = API_RESOURCES.flatMap((resource): ApiKeyScope[] => [`${resource}:read`, `${resource}:write`]);

/** New keys default to read-only access until the creator opts into writes. */
export const DEFAULT_API_KEY_SCOPES: readonly ApiKeyScope[] = ["invoices:read", "clients:read"];
