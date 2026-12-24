import { describe, expect, it } from "vitest";

import { createInvitationToken, hashInvitationToken, invitationProblem } from "@/lib/team/invitations";

const now = new Date("2026-08-13T00:00:00.000Z");

describe("team invitations", () => {
  it("makes a random token for the link and a digest and expiry to store", () => {
    const { token, tokenHash, expiresAt } = createInvitationToken(now);
    expect(token).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(tokenHash).toBe(hashInvitationToken(token));
    expect(tokenHash).not.toContain(token);
    expect(expiresAt.toISOString()).toBe("2026-08-20T00:00:00.000Z");
    expect(createInvitationToken(now).token).not.toBe(token);
  });

  it("is only usable by the invited address, once, until it expires or is withdrawn", () => {
    const invitation = { email: "ari@studio.test", expiresAt: new Date(now.getTime() + 1), acceptedAt: null, revokedAt: null };
    const code = (changes: Partial<typeof invitation> | null, email = "Ari@Studio.test") =>
      invitationProblem(changes && { ...invitation, ...changes }, email, now)?.code ?? null;

    expect(code({})).toBeNull();
    expect(code(null)).toBe("INVITATION_NOT_FOUND");
    expect(code({}, "eve@studio.test")).toBe("INVITATION_OTHER_ACCOUNT");
    expect(code({ acceptedAt: now } as never)).toBe("INVITATION_USED");
    expect(code({ revokedAt: now } as never)).toBe("INVITATION_REVOKED");
    expect(code({ expiresAt: now })).toBe("INVITATION_EXPIRED");
  });
});
