import { type DefaultSession } from "next-auth";
import "next-auth/jwt";

declare module "next-auth" {
  interface Session {
    user?: DefaultSession["user"] & {
      id: string;
      /** Whether the owner of the address has confirmed it. */
      emailVerified?: boolean;
    };
  }

  interface User {
    id: string;
    sessionVersion?: number;
  }
}

declare module "next-auth/jwt" {
  interface JWT {
    /** False when the account behind the token no longer accepts it (lib/auth/session.ts). */
    active?: boolean;
    sessionVersion?: number;
    emailVerified?: boolean;
  }
}
