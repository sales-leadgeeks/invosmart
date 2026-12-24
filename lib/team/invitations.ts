import { createHash, randomBytes } from "node:crypto";

import { DomainError } from "@/lib/errors";

const INVITATION_DAYS = 7;

/** Only the digest is stored. The token has 256 random bits, so a fast hash is enough. */
export const hashInvitationToken = (token: string): string => createHash("sha256").update(token, "utf8").digest("hex");

/** The token goes into the link and is never stored; the rest is saved with the invitation. */
export const createInvitationToken = (now = new Date()) => {
  const token = randomBytes(32).toString("base64url");
  return { token, tokenHash: hashInvitationToken(token), expiresAt: new Date(now.getTime() + INVITATION_DAYS * 86_400_000) };
};

type Invitation = { email: string; expiresAt: Date; acceptedAt: Date | null; revokedAt: Date | null };

/** Why the person signed in as `email` cannot use an invitation, or null when they can. */
export const invitationProblem = (invitation: Invitation | null, email: string, now = new Date()): DomainError | null => {
  if (!invitation) return new DomainError("INVITATION_NOT_FOUND", "Invitation not found", 404);
  if (invitation.email.toLowerCase() !== email.toLowerCase()) {
    return new DomainError("INVITATION_OTHER_ACCOUNT", "The invitation is for another email address", 403);
  }
  if (invitation.acceptedAt) return invitationUsed();
  if (invitation.revokedAt) return new DomainError("INVITATION_REVOKED", "The invitation was withdrawn", 410);
  if (invitation.expiresAt <= now) return new DomainError("INVITATION_EXPIRED", "The invitation has expired", 410);
  return null;
};

export const invitationUsed = () => new DomainError("INVITATION_USED", "The invitation was already accepted", 409);
