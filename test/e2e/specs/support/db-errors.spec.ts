import { expect, test } from "@playwright/test";

import {
  apiRequest,
  createClient,
  ensureActiveWorkspace,
  registerAndLogin,
  registerUser,
  uniqueEmail,
} from "../../support/api-factories";
import { loginViaCredentialsApi } from "../../support/auth";

// A unique violation inside the app must not cost the requests after it.
// node-postgres opens a new connection after a failed statement, and the app has
// only one here (test/e2e/support/db/pglite-command.mjs).
//
// Two triggers are used for a unique violation reaching the app's connection:
// a registration race (tolerant: no INSERT of a loser may reach the index; a
// taken address answers like a new one either way) and concurrent creates of one client
// email in one workspace (@@unique([organizationId, email])). Deterministic
// P2002 coverage lives in
// test/integration/db/pglite-errors.test.ts.
test.describe("database errors leave the app working", () => {
  test("duplicate registrations (one after the other and a racing P2002) are followed by working requests", async ({
    request,
  }) => {
    const password = "E2e-Passw0rd!";

    // Sequential duplicate: found by the pre-check, answered like a new one.
    const first = await registerUser(request, { email: uniqueEmail("dup"), password });
    const again = await apiRequest(request, "POST", "/api/auth/register", {
      data: { name: "Dup", email: first.email, password },
    });
    expect(again.status()).toBe(201);

    // Racing duplicates may pass the pre-check together; a loser's INSERT then
    // hits the unique index (Prisma P2002) and is answered the same.
    const raceEmail = uniqueEmail("race");
    const race = await Promise.all(
      Array.from({ length: 4 }, () =>
        apiRequest(request, "POST", "/api/auth/register", { data: { name: "Race", email: raceEmail, password } }),
      ),
    );
    expect(race.map((r) => r.status())).toEqual([201, 201, 201, 201]);

    // The very next requests succeed.
    const raced = await loginViaCredentialsApi(request, { email: raceEmail, password });
    expect(raced.email).toBe(raceEmail);
    await ensureActiveWorkspace(request);
    const client = await createClient(request);
    expect(client.id).toBeTruthy();

    // Concurrent creates may pass the pre-check together; a loser's INSERT
    // hits @@unique([organizationId, email]).
    const sharedEmail = uniqueEmail("p2002");
    const creates = await Promise.all(
      Array.from({ length: 4 }, () =>
        apiRequest(request, "POST", "/api/clients", { data: { name: "P2002 trigger", email: sharedEmail } }),
      ),
    );
    const createStatuses = creates.map((r) => r.status()).sort();
    test.info().annotations.push({ type: "p2002-trigger-statuses", description: createStatuses.join(",") });
    expect(createStatuses).toEqual([201, 409, 409, 409]);
    await registerAndLogin(request);
    const clients = await apiRequest(request, "GET", "/api/clients");
    expect(clients.status()).toBe(200);
  });
});
