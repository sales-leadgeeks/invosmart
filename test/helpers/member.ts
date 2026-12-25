import { vi } from "vitest";

type Delegates = { user: { findUnique: unknown }; membership: { findUnique: unknown } };

/** Lets the database doubles answer as if this person were a member of the workspace "org-1". */
export const actAsMember = ({ user, membership }: Delegates, { userId = "user-1", role = "OWNER" } = {}): void => {
  vi.mocked(user.findUnique as () => Promise<unknown>).mockResolvedValue({ id: userId, activeOrganizationId: "org-1" });
  vi.mocked(membership.findUnique as () => Promise<unknown>).mockResolvedValue({ id: "m-1", organizationId: "org-1", userId, role });
};
