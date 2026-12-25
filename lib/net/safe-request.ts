import { lookup as dnsLookup, type LookupAddress } from "node:dns";
import http from "node:http";
import https from "node:https";
import { isIP } from "node:net";

import { z } from "zod";

import { E2E_PROVIDER_BASE_URL_ENV, parseE2eProviderBaseUrl } from "@/lib/payments/e2e-provider-base";

import { isPublicAddress } from "./public-address";

/**
 * HTTP requests to URLs that customers enter (webhooks, logos). They must never
 * reach this server's own network: only https on public addresses, no
 * credentials in the URL, no redirects, bounded time and size. The address is
 * checked in the socket's own DNS lookup, so a name cannot resolve to a public
 * address for the check and to a private one for the connection.
 */
export class UnsafeUrlError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "UnsafeUrlError";
  }
}

/** The loopback stub of the e2e suite. The app refuses to start with the variable on Vercel. */
const isE2eStub = (url: URL): boolean => {
  if (process.env.VERCEL || process.env.VERCEL_ENV) return false;
  return parseE2eProviderBaseUrl(process.env[E2E_PROVIDER_BASE_URL_ENV])?.origin === url.origin;
};

/** Checks everything that does not need the network. Use it when a URL is saved. */
export const parsePublicUrl = (value: string): URL => {
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    throw new UnsafeUrlError("The URL is not valid");
  }
  if (isE2eStub(url)) return url;
  if (url.protocol !== "https:") throw new UnsafeUrlError("The URL must use https");
  if (url.username || url.password) throw new UnsafeUrlError("The URL must not contain credentials");
  const host = url.hostname.replace(/^\[|\]$/g, "");
  if (isIP(host) ? !isPublicAddress(host) : !host.includes(".") || /\.(local|localhost|internal|home\.arpa)\.?$/i.test(host)) {
    throw new UnsafeUrlError("The URL must point to a public host");
  }
  return url;
};

/** `parsePublicUrl` for input that is stored. */
export const PublicUrlSchema = z
  .string()
  .trim()
  .max(2_000)
  .superRefine((value, context) => {
    try {
      parsePublicUrl(value);
    } catch (error) {
      context.addIssue({ code: "custom", message: error instanceof UnsafeUrlError ? error.message : "The URL is not valid" });
    }
  });

type SocketLookup = NonNullable<https.RequestOptions["lookup"]>;

/** Exported for tests, which pass their own resolver. */
export const createPublicLookup = (resolve: typeof dnsLookup = dnsLookup): SocketLookup => (hostname, options, callback) => {
  resolve(hostname, { ...options, all: true }, (error, addresses) => {
    if (error) return callback(error, "", 0);
    const list = addresses as LookupAddress[];
    if (list.length === 0 || list.some(({ address }) => !isPublicAddress(address))) {
      return callback(new UnsafeUrlError("The host resolves to a non-public address"), "", 0);
    }
    if (options.all) return (callback as unknown as (error: null, addresses: LookupAddress[]) => void)(null, list);
    return callback(null, list[0].address, list[0].family);
  });
};

export type SafeRequestOptions = {
  method?: "GET" | "POST";
  headers?: Record<string, string>;
  body?: string;
  timeoutMs?: number;
  /** Longer responses are cut off with an error. */
  maxBytes?: number;
};

export type SafeResponse = { status: number; headers: http.IncomingHttpHeaders; body: Buffer };

export const safeRequest = (
  target: string,
  { method = "GET", headers = {}, body, timeoutMs = 10_000, maxBytes = 1_000_000 }: SafeRequestOptions = {},
): Promise<SafeResponse> => {
  const url = parsePublicUrl(target);
  const stub = isE2eStub(url);
  const transport = url.protocol === "http:" ? http : https;
  return new Promise((resolve, reject) => {
    const request = transport.request(
      url,
      {
        method,
        headers: { ...headers, ...(body === undefined ? {} : { "content-length": String(Buffer.byteLength(body)) }) },
        signal: AbortSignal.timeout(timeoutMs),
        ...(stub ? {} : { lookup: createPublicLookup() }),
      },
      (response) => {
        const chunks: Buffer[] = [];
        let size = 0;
        response.on("data", (chunk: Buffer) => {
          size += chunk.length;
          if (size > maxBytes) request.destroy(new Error("The response is too large"));
          else chunks.push(chunk);
        });
        response.on("end", () => resolve({ status: response.statusCode ?? 0, headers: response.headers, body: Buffer.concat(chunks) }));
        response.on("error", reject);
      },
    );
    request.on("error", reject);
    request.end(body);
  });
};
