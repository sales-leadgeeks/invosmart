import { cookies, headers } from "next/headers";
import { type NextAuthOptions, type Profile } from "next-auth";
import Credentials from "next-auth/providers/credentials";
import Google from "next-auth/providers/google";

import { refreshToken } from "@/lib/auth/session";
import { mayRegisterWithProvenEmail } from "@/lib/auth/registration";
import { signInWithPassword } from "@/lib/auth/sign-in";
import { db } from "@/lib/db";
import { createUserWithPersonalWorkspace, isUniqueConstraintError } from "@/lib/workspaces";
import { getClientIp, logAuditEvent, AuditAction, AuditEntity } from "@/lib/audit/auditLogger";
import { LOCALE_COOKIE, type Locale } from "@/lib/i18n/core";
import { chooseLocale } from "@/lib/i18n/negotiate";
import { logger } from "@/lib/logger";

/** next-auth does not hand its events the request; null outside of one. */
const currentIpAddress = async (): Promise<string | null> => {
  try {
    return getClientIp({ headers: await headers() } as Request);
  } catch {
    return null;
  }
};

/** The language of the page they came from; undefined outside of a request. */
const currentLocale = async (): Promise<Locale | undefined> => {
  try {
    return chooseLocale((await cookies()).get(LOCALE_COOKIE)?.value, (await headers()).get("accept-language"));
  } catch {
    return undefined;
  }
};

const providers: NextAuthOptions["providers"] = [
  Credentials({
    name: "Credentials",
    credentials: {
      email: { label: "Email", type: "email" },
      password: { label: "Password", type: "password" },
      code: { label: "Code", type: "text" },
    },
    // An error message ends up in next-auth's answer; signInWithPassword only throws codes.
    authorize: async (credentials) => signInWithPassword(db, credentials, await currentIpAddress()),
  }),
];

/** The sign-in page offers Google only when this deployment has it. */
export const isGoogleConfigured = () => Boolean(process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET);

if (isGoogleConfigured()) {
  providers.push(
    Google({
      clientId: process.env.GOOGLE_CLIENT_ID!,
      clientSecret: process.env.GOOGLE_CLIENT_SECRET!,
    }),
  );
}

/**
 * Error codes surfaced on `/auth/login?error=<code>`. The login form maps each
 * one to a user-facing message; raw error messages must never reach the URL
 * (next-auth would otherwise echo a thrown `error.message` into it).
 */
export const GOOGLE_SIGNIN_ERRORS = {
  /** Google did not assert `email_verified: true` for this identity. */
  emailNotVerified: "GoogleEmailNotVerified",
  /** A password (credentials) account already owns this email. */
  passwordAccountExists: "GooglePasswordAccountExists",
  /** New here, and nobody invited this address. */
  registrationClosed: "RegistrationClosed",
  /** Any unexpected failure; details are logged server-side only. */
  failed: "OAuthCallback",
} as const;

const loginErrorRedirect = (code: string) => `/auth/login?error=${encodeURIComponent(code)}`;

type GoogleDbUser = { id: string; email: string; name: string | null; sessionVersion: number };

type GoogleUserResult =
  | { status: "ok"; user: GoogleDbUser }
  | { status: "password_account"; userId: string }
  | { status: "registration_closed" };

/**
 * Sign-in with Google has no adapter (JWT sessions), so the user row is
 * created here. First sign-in creates the user together with a personal
 * workspace. Returning Google-only users (no password) only get their display
 * name refreshed, so an existing user without a membership is not
 * auto-provisioned (enforce mode keeps failing closed for them).
 *
 * An existing user that has a password is never linked: anyone could have
 * registered a victim's address, and Google sign-in would go around the
 * account's own two-factor code. Those users keep signing in with their password.
 */
const upsertGoogleUser = async (email: string, name: string): Promise<GoogleUserResult> => {
  const signInExisting = async (existing: {
    id: string;
    password?: string | null;
  }): Promise<GoogleUserResult> => {
    if (existing.password != null) {
      return { status: "password_account", userId: existing.id };
    }
    return { status: "ok", user: await db.user.update({ where: { email }, data: { name, emailVerifiedAt: new Date() } }) };
  };

  const existing = await db.user.findUnique({ where: { email } });
  if (existing) {
    return signInExisting(existing);
  }
  if (!(await mayRegisterWithProvenEmail(db, email))) return { status: "registration_closed" };

  try {
    const user = await createUserWithPersonalWorkspace<GoogleDbUser>({
      email,
      name,
      password: null,
      emailVerifiedAt: new Date(),
      locale: await currentLocale(),
    });
    return { status: "ok", user };
  } catch (error) {
    // Lost a race with a concurrent first sign-in or registration for the same
    // email. Re-read the winner: only a password-less user may be signed in.
    if (isUniqueConstraintError(error)) {
      const winner = await db.user.findUnique({ where: { email } });
      if (winner) {
        return signInExisting(winner);
      }
    }
    throw error;
  }
};

const auditGoogleRefusal = (reason: string, userId?: string) => {
  void logAuditEvent({
    userId: userId ?? null,
    action: AuditAction.AUTH_LOGIN_FAILURE,
    entity: AuditEntity.AUTH,
    details: { provider: "google", reason },
  });
};

type GoogleSignInArgs = {
  user: { id?: string; email?: string | null; name?: string | null; sessionVersion?: number };
  account: { providerAccountId?: string } | null;
  /** Raw Google ID-token claims (`GoogleProfile`); `email_verified` is not on next-auth's base `Profile`. */
  profile?: Profile | null;
};

/**
 * Returns `true` to continue, or a relative redirect (next-auth accepts a
 * string from `signIn` as the redirect target). Never throws.
 */
const handleGoogleSignIn = async ({
  user,
  profile,
}: GoogleSignInArgs): Promise<true | string> => {
  try {
    // Google's ID token carries `email_verified`; next-auth passes the raw
    // claims as `profile`. Require a real boolean `true` (fail closed).
    if ((profile as { email_verified?: unknown } | null | undefined)?.email_verified !== true) {
      auditGoogleRefusal("email_not_verified");
      return loginErrorRedirect(GOOGLE_SIGNIN_ERRORS.emailNotVerified);
    }

    if (!user.email) {
      auditGoogleRefusal("missing_email");
      return loginErrorRedirect(GOOGLE_SIGNIN_ERRORS.failed);
    }

    const email = user.email.toLowerCase();
    const result = await upsertGoogleUser(email, user.name ?? email);

    if (result.status === "password_account") {
      auditGoogleRefusal("password_account_exists", result.userId);
      return loginErrorRedirect(GOOGLE_SIGNIN_ERRORS.passwordAccountExists);
    }
    if (result.status === "registration_closed") {
      auditGoogleRefusal("registration_closed");
      return loginErrorRedirect(GOOGLE_SIGNIN_ERRORS.registrationClosed);
    }

    user.id = result.user.id;
    user.email = result.user.email;
    user.name = result.user.name ?? user.name;
    user.sessionVersion = result.user.sessionVersion;
    return true;
  } catch (error) {
    // Log only the error class/code, not the message: Prisma messages can
    // embed query arguments (email addresses).
    const code = (error as { code?: unknown } | null)?.code;
    logger.error("Google sign-in failed", {
      cause: error instanceof Error ? error.name : typeof error,
      code: typeof code === "string" ? code : undefined,
    });
    return loginErrorRedirect(GOOGLE_SIGNIN_ERRORS.failed);
  }
};

/**
 * AUTH_LOGIN_SUCCESS belongs to the user's active workspace (when they have
 * one and are still a member), so the workspace-scoped audit API lists it. Never throws: the lookup
 * and the write are best-effort like every audit entry.
 */
const logSignInSuccess = async (userId: string | null, email: string | null, provider: string) => {
  const ipAddress = await currentIpAddress();
  let tenantId: string | null = null;
  if (userId) {
    try {
      const row = await db.user.findUnique({ where: { id: userId }, select: { activeOrganizationId: true } });
      const activeOrganizationId = row?.activeOrganizationId ?? null;
      if (activeOrganizationId) {
        // activeOrganizationId is not cleared when a member is removed, so only
        // tenant the entry to a workspace the user still belongs to.
        const membership = await db.membership.findUnique({
          where: { organizationId_userId: { organizationId: activeOrganizationId, userId } },
          select: { id: true },
        });
        tenantId = membership ? activeOrganizationId : null;
      }
    } catch {
      // Fall back to an untenanted entry rather than losing the audit row.
    }
  }
  await logAuditEvent({
    tenantId,
    userId,
    action: AuditAction.AUTH_LOGIN_SUCCESS,
    entity: AuditEntity.AUTH,
    details: { provider, email },
    ipAddress,
  });
};

export const authOptions: NextAuthOptions = {
  session: { strategy: "jwt" },
  providers,
  pages: {
    signIn: "/auth/login",
    error: "/auth/login",
  },
  events: {
    async signIn({ user, account }) {
      void logSignInSuccess(user?.id ?? null, user?.email ?? null, account?.provider ?? "credentials");
    },
    async signOut({ token, session }) {
      const userId = token?.sub ?? (session as { user?: { id?: string } })?.user?.id ?? null;
      const email = token?.email ?? (session as { user?: { email?: string } })?.user?.email ?? null;
      void logAuditEvent({
        userId,
        action: AuditAction.AUTH_LOGOUT,
        entity: AuditEntity.AUTH,
        details: {
          email,
        },
      });
    },
  },
  callbacks: {
    async signIn({ user, account, profile }) {
      if (account?.provider === "google") {
        return handleGoogleSignIn({ user, account, profile });
      }

      return true;
    },
    // `user` is only there while signing in; every later read checks the token.
    async jwt({ token, user }) {
      if (!user) return refreshToken(token);
      return { sub: user.id, email: user.email, name: user.name, sessionVersion: user.sessionVersion ?? 0 };
    },
    async session({ session, token }) {
      // An object without keys is how next-auth says "not signed in".
      if (!token.active || !token.sub) return {} as typeof session;
      return {
        ...session,
        user: { id: token.sub, email: token.email, name: token.name, emailVerified: token.emailVerified },
      };
    },
    async redirect({ url, baseUrl }) {
      if (url.startsWith("/")) {
        return `${baseUrl}${url}`;
      }

      try {
        const targetUrl = new URL(url);
        if (targetUrl.origin === baseUrl) {
          return url;
        }
      } catch {
        // Ignore invalid URLs and fallback to baseUrl.
      }

      return baseUrl;
    },
  },
};
