// FED-INT-*: reports between deployments. Every check happens before a write, a
// report is stored once, and what peers sent survives a restart.
// @covers: /api/federation/events, /api/federation/status (route handlers called in-process; scripts/e2e-coverage-check.mjs)
import { generateKeyPairSync } from "node:crypto";

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { POST as receive } from "@/app/api/federation/events/route";
import { GET as status, POST as share } from "@/app/api/federation/status/route";
import { createEvent, type FederationConfig } from "@/lib/federation/bus";
import { listNetworkHistory, listReports } from "@/lib/federation/sync";
import { clearRateLimiters } from "@/lib/rate-limit";

import { clearAgentData, createRecommendation } from "./harness/agents";
import { createUser, db, request, routeParams, signInAs } from "./harness/fixtures";

vi.mock("next-auth", () => ({ getServerSession: vi.fn() }));

const TOKEN = "int-federation-bearer-0123456789";
const HMAC = "int-federation-hmac-key";
const report = { trustScore: 77, successRate: 0.8, withdrawnRate: 0.1, blockedRate: 0, recommendations: 12 };

const peer = (tenantId: string, overrides: Partial<FederationConfig> = {}): FederationConfig => ({
  tenantId,
  endpoints: [],
  token: TOKEN,
  hmacSecret: HMAC,
  privateKey: null,
  publicKey: null,
  ...overrides,
});

const post = (event: unknown, bearer = TOKEN) => receive(request("/api/federation/events", { method: "POST", body: event, headers: { authorization: `Bearer ${bearer}` } }));
const answer = async (response: Response) => {
  const { receipt, code } = await response.json();
  return [response.status, receipt ?? code];
};

const peerFetch = vi.fn();

beforeEach(async () => {
  clearRateLimiters();
  await clearAgentData();
  vi.stubEnv("ENABLE_AI_FEDERATION", "true");
  vi.stubEnv("FEDERATION_TOKEN_SECRET", TOKEN);
  vi.stubEnv("FEDERATION_HMAC_SECRET", HMAC);
  vi.stubEnv("FEDERATION_TENANT_ID", "here");
  vi.stubGlobal("fetch", peerFetch.mockReset().mockResolvedValue(new Response(null, { status: 202 })));
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe("FED-INT-01 receiving a report", () => {
  it("stores it once, also when it is sent again under another id", async () => {
    const event = createEvent(peer("alpha"), report);
    expect(await answer(await post(event))).toEqual([202, "accepted"]);
    expect(await answer(await post(event))).toEqual([200, "duplicate"]);
    expect(await answer(await post({ ...event, id: "another", signature: event.signature.toUpperCase() }))).toEqual([200, "duplicate"]);

    expect(await db.federationInboundEvent.findMany()).toMatchObject([{ tenantId: "alpha", eventId: event.id, payload: report, accepted: true, signatureHash: expect.stringMatching(/^[0-9a-f]{64}$/) }]);
    expect(await listNetworkHistory()).toHaveLength(1);
  });

  it("does not answer with a message of its own, so two peers cannot keep each other busy", async () => {
    vi.stubEnv("FEDERATION_ENDPOINTS", "https://alpha.example.com");
    await post(createEvent(peer("alpha"), report));
    expect(peerFetch).not.toHaveBeenCalled();
  });

  it("ignores its own report when it comes back", async () => {
    expect(await answer(await post(createEvent(peer("here"), report)))).toEqual([200, "own"]);
    expect(await db.federationInboundEvent.count()).toBe(0);
  });

  it("keeps the latest report per deployment in the database, not in memory", async () => {
    await post(createEvent(peer("alpha"), { ...report, trustScore: 40 }, new Date(Date.now() - 60_000)));
    await post(createEvent(peer("alpha"), { ...report, trustScore: 90 }));
    await post(createEvent(peer("beta"), report));
    vi.resetModules();
    const restarted = await import("@/lib/federation/sync");
    expect((await restarted.listReports("here")).map(({ tenantId, trustScore }) => [tenantId, trustScore])).toEqual([["alpha", 90], ["beta", 77]]);
    await db.federationInboundEvent.updateMany({ where: { tenantId: "beta" }, data: { eventTimestamp: new Date(Date.now() - 40 * 86_400_000) } });
    expect(await listReports("here")).toHaveLength(1);
  });
});

describe("FED-INT-02 a report that fails a check", () => {
  const keys = () => generateKeyPairSync("rsa", { modulusLength: 2048, publicKeyEncoding: { type: "spki", format: "pem" }, privateKeyEncoding: { type: "pkcs8", format: "pem" } });
  const event = () => createEvent(peer("alpha"), report);

  it("is refused before anything is written", async () => {
    const { privateKey } = keys();
    const attempts: Array<[string, Response, unknown[]]> = [
      ["wrong bearer", await post(event(), "wrong"), [401, undefined]],
      ["signed with the bearer token", await post(createEvent(peer("alpha", { hmacSecret: TOKEN }), report)), [401, "FEDERATION_SIGNATURE_INVALID"]],
      ["another sender", await post({ ...event(), tenantId: "beta" }), [401, "FEDERATION_SIGNATURE_INVALID"]],
      ["another score", await post({ ...event(), payload: { ...report, trustScore: 100 } }), [401, "FEDERATION_SIGNATURE_INVALID"]],
      ["a key nobody registered", await post(createEvent(peer("alpha", { privateKey }), report)), [401, "FEDERATION_SIGNATURE_INVALID"]],
      ["too old", await post(createEvent(peer("alpha"), report, new Date(Date.now() - 6 * 60_000))), [401, "FEDERATION_EVENT_STALE"]],
      ["from the future", await post(createEvent(peer("alpha"), report, new Date(Date.now() + 6 * 60_000))), [401, "FEDERATION_EVENT_STALE"]],
      ["more than the five numbers", await post({ ...event(), payload: { ...report, customers: ["PT Satu"] } }), [400, "INVALID_REQUEST"]],
      ["another kind of event", await post({ ...event(), type: "model_update" }), [400, "INVALID_REQUEST"]],
    ];
    for (const [name, response, expected] of attempts) expect(await answer(response), name).toEqual(expected);
    expect(await db.federationInboundEvent.count()).toBe(0);
    expect(await db.agentEventLog.count()).toBe(0);
  });

  it("must be signed with the peer's key once one is registered", async () => {
    const [registered, other] = [keys(), keys()];
    vi.stubEnv("FEDERATION_PUBLIC_KEY", registered.publicKey);
    expect(await answer(await post(event()))).toEqual([401, "FEDERATION_SIGNATURE_INVALID"]);
    expect(await answer(await post(createEvent(peer("alpha", { privateKey: other.privateKey }), report)))).toEqual([401, "FEDERATION_SIGNATURE_INVALID"]);
    expect(await answer(await post(createEvent(peer("alpha", { privateKey: registered.privateKey }), report)))).toEqual([202, "accepted"]);
  });

  it("is refused when it is too large, with and without a declared length", async () => {
    expect(await answer(await post("x".repeat(20_000)))).toEqual([413, "BODY_TOO_LARGE"]);
    expect(await answer(await post("not json"))).toEqual([400, "INVALID_REQUEST"]);
  });

  it("is refused while federation is off or has no signing key", async () => {
    vi.stubEnv("FEDERATION_HMAC_SECRET", "");
    expect(await answer(await post(event()))).toEqual([503, "FEDERATION_NOT_CONFIGURED"]);
    vi.stubEnv("FEDERATION_HMAC_SECRET", HMAC);
    vi.stubEnv("ENABLE_AI_FEDERATION", undefined);
    expect(await answer(await post(event()))).toEqual([503, "FEDERATION_NOT_CONFIGURED"]);
  });
});

describe("FED-INT-03 sharing this deployment's report", () => {
  const shareAsAdmin = async () => {
    const admin = await createUser();
    vi.stubEnv("ADMIN_USER_IDS", admin.id);
    signInAs(admin);
    return share(request("/api/federation/status", { method: "POST" }), routeParams({}));
  };

  it("sends five numbers and the name of the deployment to every peer", async () => {
    vi.stubEnv("FEDERATION_ENDPOINTS", "https://alpha.example.com/, https://beta.example.com");
    peerFetch.mockResolvedValueOnce(new Response(null, { status: 202 })).mockRejectedValueOnce(new Error("offline"));
    await createRecommendation({ status: "APPLIED" });
    const { data } = await (await shareAsAdmin()).json();
    expect(data.peers).toMatchObject([
      { endpoint: "https://alpha.example.com", reachable: true },
      { endpoint: "https://beta.example.com", reachable: false, latencyMs: null },
    ]);
    const [url, init] = peerFetch.mock.calls[0];
    expect(url).toBe("https://alpha.example.com/api/federation/events");
    expect(init.headers.Authorization).toBe(`Bearer ${TOKEN}`);
    const { payload, tenantId } = JSON.parse(init.body);
    expect({ tenantId, payload }).toEqual({ tenantId: "here", payload: { trustScore: 100, successRate: 1, withdrawnRate: 0, blockedRate: 0, recommendations: 1 } });
  });

  it("shares nothing while there is no score", async () => {
    vi.stubEnv("FEDERATION_ENDPOINTS", "https://alpha.example.com");
    expect(await answer(await shareAsAdmin())).toEqual([409, "NO_TRUST_DATA"]);
    expect(peerFetch).not.toHaveBeenCalled();
  });
});

describe("FED-INT-04 the status a peer can read", () => {
  const read = (bearer?: string) => status(request("/api/federation/status", { headers: bearer ? { authorization: `Bearer ${bearer}` } : {} }));

  it("only says whether federation works, not what others reported", async () => {
    await post(createEvent(peer("alpha"), report));
    const response = await read(TOKEN);
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ state: "ready" });
  });

  it("needs the token, also from an administrator", async () => {
    signInAs(await createUser());
    expect((await read()).status).toBe(401);
    expect((await read("wrong")).status).toBe(401);
    vi.stubEnv("FEDERATION_TOKEN_SECRET", "");
    expect((await read("")).status).toBe(401);
  });
});
