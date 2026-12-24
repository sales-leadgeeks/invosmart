import type { Translate } from "@/lib/i18n";
import { csrfFetch } from "@/lib/security/csrf-client";

/** A failed API call: `code` is stable (see lib/errors.ts), `message` is English. */
export class ApiRequestError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
    readonly details?: unknown,
    /** The input the problem is about, when the server names one. */
    readonly field?: string,
  ) {
    super(message);
    this.name = "ApiRequestError";
  }
}

type RequestOptions = { method?: "GET" | "POST" | "PUT" | "PATCH" | "DELETE"; body?: unknown; signal?: AbortSignal };

/** JSON (or form data) request with the CSRF header. Resolves to the `data` of the response, or the whole body without one. */
export const apiRequest = async <T>(path: string, { method = "GET", body, signal }: RequestOptions = {}): Promise<T> => {
  let response: Response;
  try {
    response = await csrfFetch(path, {
      method,
      signal,
      ...(body === undefined
        ? {}
        : body instanceof FormData
          ? { body }
          : { headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }),
    });
  } catch (error) {
    if (signal?.aborted) throw error;
    throw new ApiRequestError(0, "NETWORK_ERROR", "Network error");
  }
  const payload = (await response.json().catch(() => null)) as {
    data?: unknown;
    error?: unknown;
    code?: string;
    details?: unknown;
    field?: string;
  } | null;
  if (!response.ok) {
    const message = typeof payload?.error === "string" ? payload.error : "Request failed";
    throw new ApiRequestError(response.status, payload?.code ?? `HTTP_${response.status}`, message, payload?.details, payload?.field);
  }
  return (payload && "data" in payload ? payload.data : payload) as T;
};

/** Text for a person: the translated error code when there is one. */
export const describeError = (error: unknown, t: Translate): string => {
  if (!(error instanceof ApiRequestError)) return t("common.unexpectedError");
  const key = `errors.${error.code}`;
  // Codes without a translation resolve to the key itself.
  const translated = (t as (key: string) => string)(key);
  return translated === key ? t("common.unexpectedError") : translated;
};
