import { withAuth, type NextRequestWithAuth } from "next-auth/middleware";
import { NextResponse, type NextFetchEvent, type NextRequest } from "next/server";
import { REQUEST_ID_HEADER, resolveRequestId } from "@/lib/request-id";
import { buildContentSecurityPolicy, createNonce } from "@/lib/security/csp";
import {
  CSRF_HEADER_NAME,
  CSRF_PROTECTED_METHODS,
  LEGACY_CSRF_COOKIE_NAME,
  generateCsrfToken,
  getCsrfCookieName,
  getCsrfCookieOptions,
  isCsrfExemptWebhook,
  validateCsrfToken,
} from "@/lib/security/csrf";

type ResponseCookies = {
  set: (name: string, value: string, options?: Record<string, unknown>) => void;
};

const PUBLIC_API_DESCRIPTION = "/api/openapi.json";

/**
 * Lets the request through with an id that the app logs and the caller sees. A
 * page also gets a Content-Security-Policy with a fresh nonce: Next reads it
 * from the request header and puts it on its scripts.
 */
const passThrough = (req: NextRequest): NextResponse => {
  const headers = new Headers(req.headers);
  const added = new Headers({ [REQUEST_ID_HEADER]: resolveRequestId(headers.get(REQUEST_ID_HEADER)) });
  if (!req.nextUrl.pathname.startsWith("/api/")) added.set("Content-Security-Policy", buildContentSecurityPolicy(createNonce()));
  added.forEach((value, name) => headers.set(name, value));
  const response = NextResponse.next({ request: { headers } });
  added.forEach((value, name) => response.headers.set(name, value));
  return response;
};

export function handleCsrfAndResponse(req: NextRequest): Response {
  const pathname = req.nextUrl?.pathname || "";
  const method = req.method ? req.method.toUpperCase() : "GET";

  const reqWithCookies = req as unknown as {
    cookies?: { get: (name: string) => { value?: string } | undefined };
  };

  // API-key clients are not browser sessions and cannot safely participate in
  // the double-submit-cookie flow. Their bearer credential is verified by the
  // versioned route itself, so CSRF protection remains enabled for all other
  // mutating /api routes.
  const isVersionedApiKeyRequest =
    pathname.startsWith("/api/v1/") &&
    /^Bearer\s+inv_live_/i.test(req.headers.get("authorization") ?? "");

  // Provider webhooks and the share-link checkout (exact path, POST only; see
  // lib/security/csrf.ts) are authenticated by a signature check inside the
  // route (provider signature or HMAC share token), not by a browser session,
  // so they bypass CSRF and do not receive a CSRF cookie.
  const isSignedWebhook = isCsrfExemptWebhook(pathname, method);
  if (isSignedWebhook) {
    return passThrough(req);
  }

  // Enforce CSRF token validation on all mutating API routes (POST, PUT, DELETE, PATCH under /api/*)
  if (
    pathname.startsWith("/api/") &&
    !pathname.startsWith("/api/auth/") &&
    !isVersionedApiKeyRequest &&
    process.env.NODE_ENV !== "test" &&
    CSRF_PROTECTED_METHODS.includes(method)
  ) {
    const cookieToken = reqWithCookies.cookies?.get(getCsrfCookieName())?.value;
    const headerToken = req.headers.get(CSRF_HEADER_NAME);

    if (!validateCsrfToken(cookieToken, headerToken)) {
      return NextResponse.json(
        { error: "Invalid or missing CSRF token" },
        { status: 403 }
      );
    }
  }

  const response = passThrough(req);

  // Client and invoice data: no copy in the browser's disk cache or a proxy.
  // Answers to other methods are never cached anyway.
  if (method === "GET" && pathname.startsWith("/api/") && pathname !== PUBLIC_API_DESCRIPTION) {
    response.headers.set("Cache-Control", "private, no-store");
  }

  // Ensure CSRF cookie is set on outgoing responses when missing
  const responseCookies = (response as unknown as { cookies: ResponseCookies }).cookies;
  const cookieName = getCsrfCookieName();
  if (!reqWithCookies.cookies?.get(cookieName)?.value) {
    responseCookies.set(cookieName, generateCsrfToken(), getCsrfCookieOptions());
  }

  // Browsers that still hold the old HttpOnly cookie cannot read it from JS and
  // it is no longer consulted, so expire it.
  if (reqWithCookies.cookies?.get(LEGACY_CSRF_COOKIE_NAME)) {
    responseCookies.set(LEGACY_CSRF_COOKIE_NAME, "", { maxAge: 0, path: "/" });
  }

  return response;
}

const guardAppAndApi = withAuth(
  function middleware(req: NextRequest) {
    return handleCsrfAndResponse(req);
  },
  {
    callbacks: {
      authorized: ({ req, token }) => {
        const pathname = req?.nextUrl?.pathname;
        if (pathname && pathname.startsWith("/app")) {
          return !!token?.sub;
        }
        return true;
      },
    },
  }
);

/** The account forms under /auth send the CSRF token too. */
const NEEDS_SESSION_OR_CSRF = /^\/(app|api|auth)(\/|$)/;

export default async function middleware(req: NextRequest, event: NextFetchEvent) {
  if (!NEEDS_SESSION_OR_CSRF.test(req.nextUrl.pathname)) return passThrough(req);
  // withAuth answers nothing for NextAuth's own routes.
  return (await guardAppAndApi(req as NextRequestWithAuth, event)) ?? passThrough(req);
}

export const config = {
  // Every page and route handler; static files and build assets are skipped.
  matcher: ["/app/:path*", "/api/:path*", "/((?!_next/|.*\\.\\w+$).*)"],
};
