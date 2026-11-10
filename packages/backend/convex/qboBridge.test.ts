import { convexTest, type TestConvex } from "convex-test";
import { afterEach, beforeEach, expect, test, vi } from "vitest";

import { api, internal } from "./_generated/api";
import type { Id } from "./_generated/dataModel";
import { collectInventory, type Collected } from "./lib/qbo/collect";
import { buildCatalog, compareInventory } from "./lib/qbo/comparison";
import { INTUIT, IntuitApp } from "./lib/qbo/intuit";
import {
  QBO_SIGNATURE_HEADER,
  READ_CATALOG_PAGE_SIZE,
  READ_PAGE_BYTE_BUDGET,
  READ_PAGE_LIMIT,
  READ_REPLY_BYTE_LIMIT,
  READ_TTL_MS,
  deriveBridgeKey,
  isRealmId,
  parseReply,
  sealCursor,
  sealEnvelope,
  type BridgeActor,
  type BridgeRequest,
  type QboItem,
  type ReadCursor,
  type ReadPage,
  type ReadStart,
  type RealmId,
} from "./lib/qbo/protocol";
import { SAVE_GRACE_MS } from "./lib/qbo/saved";
import { vaultFor } from "./lib/qbo/vault";
import schema from "./schema";
import { STAFF } from "../testing";

type Tester = TestConvex<typeof schema>;

const modules = import.meta.glob("./**/!(*.*.*)*.*s");

const CLIENT_ID = "test-client";
const CLIENT_SECRET = "test-secret";
const ACCESS = "mock-access-token";
const REFRESH = "mock-refresh-token";
const CODE = "auth-code-1";
const REALM = realm("9341455647242712");
const ACTOR: BridgeActor = { userId: "user_a", orgId: "org_a" };
const REDIRECT = "http://localhost:3001/api/quickbooks/callback";

const ENV_NAMES = [
  "INTUIT_ENVIRONMENT",
  "INTUIT_DEV_CLIENT_ID",
  "INTUIT_DEV_CLIENT_SECRET",
  "INTUIT_PROD_CLIENT_ID",
  "INTUIT_PROD_CLIENT_SECRET",
  "INTUIT_CLIENT_ID",
  "INTUIT_CLIENT_SECRET",
] as const;
const saved = new Map(ENV_NAMES.map((name) => [name, process.env[name]]));

const tokenQueue: Array<(init: RequestInit | undefined) => Response | Promise<Response>> = [];
const companyQueue: Array<() => Response | Promise<Response>> = [];
const itemQueue: Array<(url: URL) => Response | Promise<Response>> = [];
let itemServer: ((url: URL) => Response | Promise<Response>) | null = null;
const calls: Array<{ url: string; init?: RequestInit }> = [];

beforeEach(() => {
  for (const name of ENV_NAMES) delete process.env[name];
  process.env.INTUIT_DEV_CLIENT_ID = CLIENT_ID;
  process.env.INTUIT_DEV_CLIENT_SECRET = CLIENT_SECRET;
  tokenQueue.length = 0;
  companyQueue.length = 0;
  itemQueue.length = 0;
  itemServer = null;
  calls.length = 0;
  vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
    const url = String(input);
    calls.push({ url, init });
    if (url === INTUIT.token) {
      const next = tokenQueue.shift();
      if (!next) throw new Error("unexpected token call");
      return next(init);
    }
    const isCompanyApi =
      url.startsWith(`${INTUIT.apiHost.sandbox}/v3/company/`) ||
      url.startsWith(`${INTUIT.apiHost.production}/v3/company/`);
    if (isCompanyApi && new URL(url).pathname.endsWith("/query")) {
      const next = itemQueue.shift() ?? itemServer;
      if (!next) throw new Error("unexpected item query");
      return next(new URL(url));
    }
    if (isCompanyApi) {
      const next = companyQueue.shift();
      if (!next) throw new Error("unexpected company call");
      return next();
    }
    throw new Error("unexpected Intuit URL");
  });
});

afterEach(() => {
  vi.restoreAllMocks();
  for (const [name, value] of saved) restore(name, value);
});

test("rejects an unsigned, tampered, stale, or unknown bridge call without writing", async () => {
  const t = convexTest(schema, modules).withIdentity(STAFF);
  const unsigned = await t.fetch("/qbo/bridge", {
    method: "POST",
    body: JSON.stringify({ v: 1 }),
    headers: { "content-type": "application/json" },
  });
  expect(unsigned.status).toBe(401);
  expect(await unsigned.json()).toEqual({ error: "bad_signature" });

  const wrong = await post(t, { op: "status" }, { secret: "other-secret" });
  expect(wrong.status).toBe(401);
  expect(await wrong.json()).toEqual({ error: "bad_signature" });

  const tampered = await post(t, { op: "status" }, { tamper: true });
  expect(tampered.status).toBe(401);

  const stale = await post(t, { op: "status" }, { issuedAt: Date.now() - 3 * 60_000 - 1 });
  expect(await stale.json()).toEqual({ error: "stale" });

  const key = await deriveBridgeKey(CLIENT_ID, CLIENT_SECRET);
  const broken = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode("{"));
  const malformed = await t.fetch("/qbo/bridge", {
    method: "POST",
    body: "{",
    headers: { "content-type": "application/json", [QBO_SIGNATURE_HEADER]: `v1=${toBase64Url(new Uint8Array(broken))}` },
  });
  expect(await malformed.json()).toEqual({ error: "malformed" });
  expect(calls).toEqual([]);
  expect(await counts(t)).toEqual({ authorizations: 0, connections: 0 });
});

test("missing Convex keys return the selected environment's names only", async () => {
  delete process.env.INTUIT_DEV_CLIENT_SECRET;
  process.env.INTUIT_CLIENT_ID = CLIENT_ID;
  process.env.INTUIT_CLIENT_SECRET = CLIENT_SECRET;
  const t = convexTest(schema, modules).withIdentity(STAFF);
  const response = await t.fetch("/qbo/bridge", { method: "POST", body: "{}" });
  expect(response.status).toBe(503);
  const text = await response.text();
  expect(text.includes(CLIENT_SECRET)).toBe(false);
  expect(text.includes(CLIENT_ID)).toBe(false);
  expect(JSON.parse(text)).toEqual({
    error: "missing_config",
    problem: { kind: "missing", environment: "sandbox", names: ["INTUIT_DEV_CLIENT_SECRET"] },
    legacyPresent: true,
  });

  process.env.INTUIT_DEV_CLIENT_SECRET = CLIENT_SECRET;
  process.env.INTUIT_PROD_CLIENT_ID = CLIENT_ID;
  process.env.INTUIT_PROD_CLIENT_SECRET = CLIENT_SECRET;
  const sandbox = await post(t, { op: "status" });
  expect(sandbox.status).toBe(200);

  process.env.INTUIT_ENVIRONMENT = "Production";
  const invalid = await t.fetch("/qbo/bridge", { method: "POST", body: "{}" });
  expect(await invalid.json()).toEqual({ error: "missing_config", problem: { kind: "environment_invalid" }, legacyPresent: true });

  process.env.INTUIT_ENVIRONMENT = "production";
  delete process.env.INTUIT_PROD_CLIENT_SECRET;
  const production = await t.fetch("/qbo/bridge", { method: "POST", body: "{}" });
  expect(await production.json()).toMatchObject({
    problem: { kind: "missing", environment: "production", names: ["INTUIT_PROD_CLIENT_SECRET"] },
  });
  expect(calls).toEqual([]);
});

test("a request for another environment than Convex is set to is refused before any read", async () => {
  const t = convexTest(schema, modules).withIdentity(STAFF);
  for (const request of [
    { op: "check", environment: "production" },
    { op: "inventory_start", environment: "production" },
    { op: "inventory_page", environment: "production", cursor: `e30.${"A".repeat(43)}` },
    { op: "begin", environment: "production", redirectUri: REDIRECT },
  ] satisfies BridgeRequest[]) {
    const response = await post(t, request);
    expect(response.status).toBe(409);
    expect(await response.json()).toEqual({ error: "environment_mismatch", configured: "sandbox" });
  }
  expect(calls).toEqual([]);
  expect(await counts(t)).toEqual({ authorizations: 0, connections: 0 });
});

test("callback state is single use and bound to the user", async () => {
  const t = convexTest(schema, modules).withIdentity(STAFF);
  tokenQueue.push(() => grantResponse());
  companyQueue.push(() => companyResponse());
  const state = await begin(t);
  const mismatch = await post(
    t,
    { op: "complete", callback: { kind: "granted", state, code: CODE, realmId: REALM } },
    { actor: { userId: "user_b", orgId: "org_a" } },
  );
  expect(await mismatch.json()).toEqual({ outcome: "state_invalid" });
  expect(tokenCalls()).toBe(0);

  const again = await begin(t);
  const denied = await post(t, {
    op: "complete",
    callback: { kind: "declined", state: again, error: "access_denied" },
  });
  expect(await denied.json()).toEqual({ outcome: "declined" });
  expect(tokenCalls()).toBe(0);
  expect(await counts(t)).toEqual({ authorizations: 0, connections: 0 });
});

test("an expired attempt does not exchange the code", async () => {
  vi.useFakeTimers({ toFake: ["Date"] });
  try {
    vi.setSystemTime(new Date("2026-11-06T12:00:00Z"));
    const t = convexTest(schema, modules).withIdentity(STAFF);
    const state = await begin(t);
    vi.setSystemTime(new Date("2026-11-06T12:10:01Z"));
    const response = await post(t, {
      op: "complete",
      callback: { kind: "granted", state, code: CODE, realmId: REALM },
    });
    expect(await response.json()).toEqual({ outcome: "state_expired" });
    expect(calls).toEqual([]);
  } finally {
    vi.useRealTimers();
  }
});

test("replaying a callback exchanges the code once", async () => {
  const t = convexTest(schema, modules).withIdentity(STAFF);
  tokenQueue.push(() => grantResponse(), () => grantResponse());
  companyQueue.push(() => companyResponse());
  const state = await begin(t);
  const first = await post(t, { op: "complete", callback: { kind: "granted", state, code: CODE, realmId: REALM } });
  const firstText = await first.text();
  expect(JSON.parse(firstText)).toEqual({ outcome: "connected" });
  expect(firstText.includes(ACCESS)).toBe(false);
  expect(firstText.includes(CODE)).toBe(false);
  const second = await post(t, { op: "complete", callback: { kind: "granted", state, code: CODE, realmId: REALM } });
  expect(await second.json()).toEqual({ outcome: "state_invalid" });
  expect(tokenCalls()).toBe(1);
});

test("callback and exchange failures leave no connection", async () => {
  const t = convexTest(schema, modules).withIdentity(STAFF);
  const state = await begin(t);
  const malformed = await post(t, { op: "complete", callback: { kind: "malformed", state } });
  expect(await malformed.json()).toEqual({ outcome: "malformed_callback" });
  expect(calls).toEqual([]);

  const cases = [
    { response: () => errorResponse(400, "invalid_grant"), outcome: "code_rejected" },
    { response: () => errorResponse(401, "invalid_client"), outcome: "client_rejected" },
    { response: () => errorResponse(503, "down"), outcome: "provider_unavailable" },
  ];
  for (const item of cases) {
    tokenQueue.push(item.response);
    const next = await begin(t);
    const response = await post(t, {
      op: "complete",
      callback: { kind: "granted", state: next, code: CODE, realmId: REALM },
    });
    expect(await response.json()).toEqual({ outcome: item.outcome });
  }
  expect(await counts(t)).toEqual({ authorizations: 0, connections: 0 });
  expect(tokenCalls()).toBe(3);
});

test("a successful connection stores a seal and leaves warehouse rows unchanged", async () => {
  const t = convexTest(schema, modules).withIdentity(STAFF);
  await seedWarehouse(t);
  const before = await warehouseDump(t);
  tokenQueue.push(() => grantResponse());
  companyQueue.push(() => companyResponse());
  const state = await begin(t);
  const response = await post(t, { op: "complete", callback: { kind: "granted", state, code: CODE, realmId: REALM } });
  expect(await response.json()).toEqual({ outcome: "connected" });
  const row = await connection(t);
  expect(row?.credential.kind).toBe("usable");
  if (row?.credential.kind !== "usable") return;
  expect(row.credential.sealed.includes(ACCESS)).toBe(false);
  expect(row.credential.sealed.includes(REFRESH)).toBe(false);
  const opened = await vaultFor(IntuitApp.from(CLIENT_ID, CLIENT_SECRET)).open(row.credential.sealed, {
    orgId: ACTOR.orgId,
    realmId: REALM,
    environment: "sandbox",
  });
  expect(opened).toEqual({ accessToken: ACCESS, refreshToken: REFRESH });
  expect(row.company).toEqual({ name: "Sandbox Clinic", legalName: "Sandbox Clinic LLC", country: "US" });
  expect(row.lastCheck.kind).toBe("ok");
  const companyCall = calls.find((call) => call.url.includes("/companyinfo/"));
  expect(companyCall?.url).toBe(`${INTUIT.apiHost.sandbox}/v3/company/${REALM}/companyinfo/${REALM}`);
  expect(new Headers(companyCall?.init?.headers).get("authorization")).toBe(`Bearer ${ACCESS}`);
  expect(await warehouseDump(t)).toEqual(before);
  expect(calls.every((call) => call.url === INTUIT.token || call.url.startsWith(`${INTUIT.apiHost.sandbox}/v3/company/`))).toBe(
    true,
  );
});

test("an expired access token refreshes once and the next check reuses it", async () => {
  const t = convexTest(schema, modules).withIdentity(STAFF);
  tokenQueue.push(() => grantResponse());
  companyQueue.push(() => companyResponse());
  await connect(t);
  await patchCredential(t, { accessExpiresAt: Date.now() - 1_000 });
  tokenQueue.push(() => grantResponse(ACCESS, "mock-refresh-token-2"));
  companyQueue.push(() => companyResponse());
  const checked = await post(t, { op: "check", environment: "sandbox" });
  expect(await checked.json()).toEqual({ outcome: "check_ok" });
  const row = await connection(t);
  expect(row?.generation).toBe(2);
  if (row?.credential.kind !== "usable") throw new Error("credential was not usable");
  const opened = await vaultFor(IntuitApp.from(CLIENT_ID, CLIENT_SECRET)).open(row.credential.sealed, {
    orgId: ACTOR.orgId,
    realmId: REALM,
    environment: "sandbox",
  });
  expect(opened?.refreshToken).toBe("mock-refresh-token-2");
  const refreshCall = calls.filter((call) => call.url === INTUIT.token).at(-1);
  expect(String(refreshCall?.init?.body).startsWith("grant_type=refresh_token")).toBe(true);
  companyQueue.push(() => companyResponse());
  const again = await post(t, { op: "check", environment: "sandbox" });
  expect(await again.json()).toEqual({ outcome: "check_ok" });
  expect(calls.filter((call) => call.url === INTUIT.token)).toHaveLength(2);
});

test("two checks share one refresh", async () => {
  const t = convexTest(schema, modules).withIdentity(STAFF);
  tokenQueue.push(() => grantResponse());
  companyQueue.push(() => companyResponse());
  await connect(t);
  await patchCredential(t, { accessExpiresAt: Date.now() - 1_000 });
  let release: (response: Response) => void = () => {};
  const gate = new Promise<Response>((resolve) => {
    release = resolve;
  });
  tokenQueue.push(() => gate);
  companyQueue.push(() => companyResponse(), () => companyResponse());
  const first = post(t, { op: "check", environment: "sandbox" });
  const second = post(t, { op: "check", environment: "sandbox" });
  await vi.waitFor(() => expect(tokenCalls()).toBe(2));
  release(grantResponse(ACCESS, "mock-refresh-token-2"));
  const results = await Promise.all([first, second]);
  expect(await results[0].json()).toEqual({ outcome: "check_ok" });
  expect(await results[1].json()).toEqual({ outcome: "check_ok" });
  expect(tokenCalls()).toBe(2);
});

test("a race loser cannot reject the newer credential", async () => {
  const t = convexTest(schema, modules).withIdentity(STAFF);
  await t.mutation(internal.qboConnection.storeGrant, {
    orgId: ACTOR.orgId,
    userId: ACTOR.userId,
    environment: "sandbox",
    realmId: REALM,
    tokens: { sealed: "v1.old", accessExpiresAt: Date.now() + 60_000, refreshExpiresAt: Date.now() + 60_000 },
  });
  await t.run(async (ctx) => {
    const row = await ctx.db.query("qboConnections").first();
    if (!row) throw new Error("missing connection");
    await ctx.db.patch(row._id, { lease: { id: "lease-b", expiresAt: Date.now() + 30_000 } });
  });
  const loser = await t.mutation(internal.qboConnection.settleAttempt, {
    orgId: ACTOR.orgId,
    attempt: { generation: 1, leaseId: "lease-a" },
    evidence: { kind: "refresh_rejected" },
  });
  expect(loser).toBe("stale");
  const winner = await t.mutation(internal.qboConnection.settleAttempt, {
    orgId: ACTOR.orgId,
    attempt: { generation: 1, leaseId: "lease-b" },
    evidence: {
      kind: "rotated",
      tokens: { sealed: "v1.new", accessExpiresAt: Date.now() + 60_000, refreshExpiresAt: Date.now() + 60_000 },
    },
  });
  expect(winner).toBe("applied");
  await t.mutation(internal.qboConnection.storeGrant, {
    orgId: ACTOR.orgId,
    userId: ACTOR.userId,
    environment: "sandbox",
    realmId: REALM,
    tokens: { sealed: "v1.grant", accessExpiresAt: Date.now() + 60_000, refreshExpiresAt: Date.now() + 60_000 },
  });
  const stale = await t.mutation(internal.qboConnection.settleAttempt, {
    orgId: ACTOR.orgId,
    attempt: { generation: 1, leaseId: "lease-b" },
    evidence: {
      kind: "rotated",
      tokens: { sealed: "v1.stale", accessExpiresAt: Date.now() + 60_000, refreshExpiresAt: Date.now() + 60_000 },
    },
  });
  expect(stale).toBe("stale");
  const row = await connection(t);
  expect(row?.generation).toBe(3);
  if (row?.credential.kind === "usable") expect(row.credential.sealed).toBe("v1.grant");
});

test("a token outage stays usable and a later invalid_grant can heal", async () => {
  const t = convexTest(schema, modules).withIdentity(STAFF);
  tokenQueue.push(() => grantResponse());
  companyQueue.push(() => companyResponse());
  await connect(t);
  await patchCredential(t, { accessExpiresAt: Date.now() - 1_000 });
  tokenQueue.push(() => errorResponse(500, "down"));
  const unavailable = await post(t, { op: "check", environment: "sandbox" });
  expect(await unavailable.json()).toEqual({ outcome: "check_unavailable" });
  expect((await connection(t))?.credential.kind).toBe("usable");

  await patchCredential(t, { accessExpiresAt: Date.now() - 1_000 });
  tokenQueue.push(() => errorResponse(400, "invalid_grant"));
  const rejected = await post(t, { op: "check", environment: "sandbox" });
  expect(await rejected.json()).toEqual({ outcome: "reconnect_required" });
  const kept = await connection(t);
  expect(kept?.credential.kind).toBe("rejected");
  if (kept?.credential.kind === "rejected") {
    const opened = await vaultFor(IntuitApp.from(CLIENT_ID, CLIENT_SECRET)).open(kept.credential.sealed, {
      orgId: ACTOR.orgId,
      realmId: REALM,
      environment: "sandbox",
    });
    expect(opened?.refreshToken).toBe(REFRESH);
  }

  tokenQueue.push(() => grantResponse(ACCESS, "mock-refresh-token-3"));
  companyQueue.push(() => companyResponse());
  const healed = await post(t, { op: "check", environment: "sandbox" });
  expect(await healed.json()).toEqual({ outcome: "check_ok" });
  expect((await connection(t))?.credential.kind).toBe("usable");
});

test("a second company 401 after a forced refresh rejects the credential and keeps the seal", async () => {
  const t = convexTest(schema, modules).withIdentity(STAFF);
  tokenQueue.push(() => grantResponse());
  companyQueue.push(() => companyResponse());
  await connect(t);
  tokenQueue.push(() => grantResponse(ACCESS, "mock-refresh-token-2"));
  companyQueue.push(() => companyResponse(401), () => companyResponse(401));
  const checked = await post(t, { op: "check", environment: "sandbox" });
  expect(await checked.json()).toEqual({ outcome: "reconnect_required" });
  const row = await connection(t);
  expect(row?.credential).toMatchObject({ kind: "rejected", by: "api" });
  expect(tokenCalls()).toBe(2);
  if (row?.credential.kind === "rejected" && row.credential.sealed) {
    const opened = await vaultFor(IntuitApp.from(CLIENT_ID, CLIENT_SECRET)).open(row.credential.sealed, {
      orgId: ACTOR.orgId,
      realmId: REALM,
      environment: "sandbox",
    });
    expect(opened?.refreshToken).toBe("mock-refresh-token-2");
  }
});

test("a lapsed refresh lifetime is lost without an Intuit call", async () => {
  const t = convexTest(schema, modules).withIdentity(STAFF);
  tokenQueue.push(() => grantResponse());
  companyQueue.push(() => companyResponse());
  await connect(t);
  const before = calls.length;
  await patchCredential(t, { refreshExpiresAt: Date.now() - 1 });
  const response = await post(t, { op: "check", environment: "sandbox" });
  expect(await response.json()).toEqual({ outcome: "reconnect_required" });
  expect(calls).toHaveLength(before);
  expect((await connection(t))?.credential).toMatchObject({ kind: "lost", reason: "refresh_expired" });
});

test("a seal that cannot be opened is lost", async () => {
  const t = convexTest(schema, modules).withIdentity(STAFF);
  tokenQueue.push(() => grantResponse());
  companyQueue.push(() => companyResponse());
  await connect(t);
  process.env.INTUIT_DEV_CLIENT_SECRET = "other-secret";
  const response = await post(t, { op: "check", environment: "sandbox" }, { secret: "other-secret" });
  expect(await response.json()).toEqual({ outcome: "reconnect_required" });
  expect((await connection(t))?.credential).toMatchObject({ kind: "lost", reason: "unreadable" });
});

test("switching Convex to production leaves the sandbox seal unopened and readable by the dev keys", async () => {
  const t = convexTest(schema, modules).withIdentity(STAFF);
  tokenQueue.push(() => grantResponse());
  companyQueue.push(() => companyResponse());
  await connect(t);
  const sealedBefore = await connection(t);
  const before = calls.length;
  useProduction();
  const check = await post(t, { op: "check", environment: "production" });
  expect(await check.json()).toEqual({ outcome: "environment_changed" });
  const read = await post(t, { op: "inventory_start", environment: "production" });
  expect(await read.json()).toEqual({ start: { kind: "stopped", stop: { kind: "environment_changed" } } });
  expect(calls).toHaveLength(before);
  expect(await connection(t)).toEqual(sealedBefore);
  const row = await connection(t);
  if (row?.credential.kind !== "usable" || row.credential.sealed === undefined) throw new Error("seal missing");
  const opened = await vaultFor(IntuitApp.from(CLIENT_ID, CLIENT_SECRET)).open(row.credential.sealed, {
    orgId: ACTOR.orgId,
    realmId: REALM,
    environment: "sandbox",
  });
  expect(opened).toEqual({ accessToken: ACCESS, refreshToken: REFRESH });
});

test("a delayed company result cannot overwrite a reconnected company", async () => {
  const t = convexTest(schema, modules).withIdentity(STAFF);
  tokenQueue.push(() => grantResponse());
  companyQueue.push(() => companyResponse());
  await connect(t);
  const nextRealm = realm("2222222222");
  companyQueue.push(async () => {
    const state = await begin(t);
    tokenQueue.push(() => grantResponse());
    companyQueue.push(() => new Response(JSON.stringify({ CompanyInfo: { CompanyName: "Clinic B" } })));
    const next = await post(t, {
      op: "complete", callback: { kind: "granted", state, code: CODE, realmId: nextRealm },
    });
    expect(await next.json()).toEqual({ outcome: "connected" });
    return companyResponse();
  });
  await post(t, { op: "check", environment: "sandbox" });
  const status = await post(t, { op: "status" });
  expect(await status.json()).toMatchObject({ status: { realmId: nextRealm, company: { name: "Clinic B" } } });
});

test("a sandbox check cannot retry against a reconnected production company", async () => {
  const t = convexTest(schema, modules).withIdentity(STAFF);
  tokenQueue.push(() => grantResponse());
  companyQueue.push(() => companyResponse());
  await connect(t);
  companyQueue.push(async () => {
    await t.mutation(internal.qboConnection.storeGrant, {
      orgId: ACTOR.orgId, userId: ACTOR.userId, environment: "production", realmId: REALM,
      tokens: { sealed: "production-seal", accessExpiresAt: 0, refreshExpiresAt: 0 },
    });
    return companyResponse(401);
  });
  const response = await post(t, { op: "check", environment: "sandbox" });
  expect(await response.json()).toEqual({ outcome: "environment_changed" });
  expect(calls.some((call) => call.url.startsWith(INTUIT.apiHost.production))).toBe(false);
  expect((await connection(t))?.credential.kind).toBe("usable");
});

test("a signed begin envelope stays single use after its OAuth state is consumed", async () => {
  const t = convexTest(schema, modules).withIdentity(STAFF);
  const key = await deriveBridgeKey(CLIENT_ID, CLIENT_SECRET);
  const sealed = await sealEnvelope(key, {
    v: 1, issuedAt: Date.now(), actor: ACTOR,
    request: { op: "begin", environment: "sandbox", redirectUri: REDIRECT },
  });
  const send = () => t.fetch("/qbo/bridge", {
    method: "POST", body: sealed.body,
    headers: { [QBO_SIGNATURE_HEADER]: sealed.signature },
  });
  const response = await send();
  expect(response.status).toBe(200);
  const body = parseReply("begin", await response.json());
  if (!body) throw new Error("missing authorize URL");
  const state = new URL(body.authorizeUrl).searchParams.get("state");
  if (!state) throw new Error("missing state");
  await post(t, { op: "complete", callback: { kind: "declined", state, error: "access_denied" } });
  const replay = await send();
  expect(replay.status).toBe(409);
  expect(await replay.json()).toEqual({ error: "replayed" });
  expect(await counts(t)).toEqual({ authorizations: 0, connections: 0 });
});

test("the company request gets its own timeout after a slow refresh", async () => {
  const t = convexTest(schema, modules).withIdentity(STAFF);
  tokenQueue.push(() => grantResponse());
  companyQueue.push(() => companyResponse());
  await connect(t);
  await patchCredential(t, { accessExpiresAt: Date.now() - 1_000 });
  const now = Date.now();
  const clock = vi.spyOn(Date, "now").mockReturnValue(now);
  tokenQueue.push(() => {
    clock.mockReturnValue(now + 16_000);
    return grantResponse();
  });
  companyQueue.push(() => {
    const signal = calls.at(-1)?.init?.signal;
    expect(signal).toBeDefined();
    expect(signal?.aborted).toBe(false);
    return companyResponse();
  });
  const timeout = vi.spyOn(AbortSignal, "timeout");
  const response = await post(t, { op: "check", environment: "sandbox" });
  expect(await response.json()).toEqual({ outcome: "check_ok" });
  expect(timeout.mock.calls.at(-1)?.[0]).toBe(15_000);
});

test("a complete read pages every source and compares the whole catalog without writing", async () => {
  const t = convexTest(schema, modules).withIdentity(STAFF);
  await seedWarehouse(t);
  await seedCatalog(t);
  tokenQueue.push(() => grantResponse());
  companyQueue.push(() => companyResponse());
  await connect(t);
  const before = await warehouseDump(t);
  const connectionBefore = await connection(t);
  const special: Record<string, Partial<QboItemJson>> = {
    "1": { Sku: " glv-1 ", QtyOnHand: 4.5 },
    "77": { Sku: "MASK-3", QtyOnHand: 10 },
    "5": { Sku: "DUP-1", QtyOnHand: 1 },
    "1500": { Sku: "dup-1", QtyOnHand: 2 },
    "9": { Sku: "ARCH-9", Active: false, QtyOnHand: -2.5 },
    "1999": { Sku: "QBO-ONLY", QtyOnHand: 3.25 },
    "1998": { QtyOnHand: 1 },
    "1997": { Sku: "GAU-2", QtyOnHand: 0 },
    "1996": { Sku: "QBO-LOC", QtyOnHand: 99 },
    "1995": { Sku: "GRP-1", Type: "Group", QtyOnHand: undefined },
  };
  const all = Array.from({ length: 2000 }, (_, index) => {
    const id = String(index + 1);
    return { ...(special[id] ? inventoryItem(id) : serviceItem(id)), ...special[id] };
  });
  itemServer = serveItems(all);

  const { outcome, replies } = await readAll(t);
  if (outcome.kind !== "complete") throw new Error(`expected a complete read, got ${JSON.stringify(outcome)}`);
  const report = outcome.report;
  expect(report).toMatchObject({
    environment: "sandbox",
    realmId: REALM,
    companyName: "Sandbox Clinic",
    qbo: { items: 2000, pages: 3, countAtStart: 2000, countAtEnd: 2000 },
    wms: { skus: 6, levels: 4, pages: 2, levelsAtQboLocation: 1, levelsAtMissingLocation: 0, orphanLevels: 0 },
    notCompared: [{ itemClass: "service", count: 1990 }],
  });
  expect(replies.map((reply) => reply.kind)).toEqual(["levels", "skus", "qbo", "qbo", "qbo_last"].sort());
  const byKey = new Map(report.rows.map((row) => [row.kind === "qbo_no_sku" ? `#${row.qbo.id}` : row.key, row]));
  expect(byKey.get("glv-1")).toMatchObject({
    kind: "differs",
    difference: "0.5",
    skuTextDiffers: true,
    wms: { sku: "GLV-1", stock: { kind: "recorded", onHand: 4 }, legacyId: { kind: "other_item", id: "77" } },
    qbo: { id: "1", qtyOnHand: 4.5 },
  });
  expect(byKey.get("mask-3")).toMatchObject({ kind: "equal", wms: { legacyId: { kind: "unset" } }, qbo: { id: "77" } });
  expect(byKey.get("dup-1")).toMatchObject({ kind: "ambiguous", wms: [{ sku: "DUP-1" }], qbo: [{ id: "1500" }, { id: "5" }] });
  expect(byKey.get("arch-9")).toMatchObject({
    kind: "not_stock",
    wms: { status: "archived" },
    qbo: { itemClass: "inactive_inventory", qtyOnHand: -2.5 },
  });
  expect(byKey.get("qbo-only")).toMatchObject({ kind: "only_qbo", qbo: { qtyOnHand: 3.25 } });
  expect(byKey.get("#1998")).toMatchObject({ kind: "qbo_no_sku" });
  expect(byKey.get("gau-2")).toMatchObject({ kind: "unmeasured", missing: "wms", wms: { stock: { kind: "no_record" } } });
  expect(byKey.get("qbo-loc")).toMatchObject({ kind: "unmeasured", missing: "wms", wms: { stock: { kind: "qbo_location_only" } } });
  expect(byKey.get("grp-1")).toMatchObject({ kind: "not_stock", wms: null, qbo: { type: "Group", itemClass: "group" } });
  expect(report.rows).toHaveLength(9);

  const queries = calls.filter((call) => call.url.includes("/query?")).map((call) => new URL(call.url));
  expect(queries.map((url) => url.searchParams.get("query"))).toEqual([
    "SELECT COUNT(*) FROM Item WHERE Active IN (true, false)",
    "SELECT * FROM Item WHERE Active IN (true, false) ORDERBY Id STARTPOSITION 1 MAXRESULTS 1000",
    "SELECT * FROM Item WHERE Active IN (true, false) ORDERBY Id STARTPOSITION 1001 MAXRESULTS 1000",
    "SELECT * FROM Item WHERE Active IN (true, false) ORDERBY Id STARTPOSITION 2001 MAXRESULTS 1000",
    "SELECT COUNT(*) FROM Item WHERE Active IN (true, false)",
  ]);
  expect(queries.every((url) => url.searchParams.get("minorversion") === "75")).toBe(true);
  expect(queries.every((url) => url.origin === INTUIT.apiHost.sandbox && url.pathname === `/v3/company/${REALM}/query`)).toBe(true);
  expect(calls.filter((call) => call.url !== INTUIT.token).every((call) => call.init?.method === "GET")).toBe(true);
  expect(await warehouseDump(t)).toEqual(before);
  expect(await connection(t)).toEqual(connectionBefore);
});

test("66,936 SKUs and 70,000 QuickBooks items read completely in bounded pages and match a single pass", async () => {
  const t = convexTest(schema, modules).withIdentity(STAFF);
  const SKUS = 66_936;
  const ITEMS = 70_000;
  await t.run(async (ctx) => {
    const warehouse = await ctx.db.insert("locations", { code: "main", name: "Main", kind: "warehouse", isDefault: true });
    const qbo = await ctx.db.insert("locations", { code: "QBO", name: "QuickBooks", kind: "qbo", isDefault: false });
    const ids: string[] = [];
    for (let index = 0; index < SKUS; index += 1) {
      ids.push(
        await ctx.db.insert("skus", {
          sku: fixtureSku(index),
          title: fixtureTitle(index),
          slug: `sku-${index}`,
          distributionClass: "otc",
          status: index % 97 === 0 ? "archived" : "active",
          qbOnHand: index % 5,
          ...(index % 1_000 === 7 ? { qboItemId: String(index + 1) } : {}),
          ...(index % 400 === 0 ? { description: "<p>".padEnd(9_000, "x") } : {}),
        }),
      );
    }
    const skuAt = (index: number) => ids[index] as Id<"skus">;
    await ctx.db.insert("inventoryLevels", { skuId: skuAt(10), locationId: warehouse, onHand: 4, reserved: 0 });
    await ctx.db.insert("inventoryLevels", { skuId: skuAt(20), locationId: warehouse, onHand: 7.5, reserved: 1 });
    await ctx.db.insert("inventoryLevels", { skuId: skuAt(30), locationId: qbo, onHand: 99, reserved: 0 });
  });
  tokenQueue.push(() => grantResponse());
  companyQueue.push(() => companyResponse());
  await connect(t);
  const before = await warehouseDump(t);
  const callsBefore = calls.length;
  const all = Array.from({ length: ITEMS }, (_, index) => fixtureItem(index));
  itemServer = serveItems(all);

  const { outcome, replies } = await readAll(t);
  if (outcome.kind !== "complete") throw new Error(`expected a complete read, got ${JSON.stringify(outcome)}`);
  const report = outcome.report;
  expect(report.wms).toEqual({ skus: SKUS, levels: 3, pages: 68, levelsAtQboLocation: 1, levelsAtMissingLocation: 0, orphanLevels: 0 });
  expect(report.qbo).toEqual({ items: ITEMS, pages: 71, countAtStart: ITEMS, countAtEnd: ITEMS });

  const expected = await t.run(async (ctx) => {
    const skus = await ctx.db.query("skus").collect();
    const levels = await ctx.db.query("inventoryLevels").collect();
    const locations = new Map((await ctx.db.query("locations").collect()).map((location) => [location._id, location.kind]));
    return compareInventory(
      buildCatalog(
        skus.map((sku) => ({ id: sku._id, sku: sku.sku, title: sku.title, status: sku.status, qboItemId: sku.qboItemId ?? null })),
        levels.map((level) => ({
          skuId: level.skuId,
          location: locations.get(level.locationId) === "qbo" ? ("qbo" as const) : ("counted" as const),
          onHand: level.onHand,
        })),
      ).skus,
      all.map(toQboItem),
    );
  });
  expect(report.rows).toEqual(expected.rows);
  expect(report.notCompared).toEqual(expected.notCompared);

  const byKey = new Map(report.rows.map((row) => [row.kind === "qbo_no_sku" ? `#${row.qbo.id}` : row.key, row]));
  expect(byKey.get("dup-w")).toMatchObject({ kind: "ambiguous", wms: [{ sku: " dup-w" }, { sku: "DUP-W" }], qbo: [] });
  expect(byKey.get("qdup")).toMatchObject({ kind: "ambiguous", wms: [], qbo: [{ id: "1000" }, { id: "1001" }] });
  expect(byKey.get("sku-10")).toMatchObject({ kind: "equal" });
  expect(byKey.get("sku-20")).toMatchObject({ kind: "differs", difference: "-0.5" });
  expect(byKey.get("sku-30")).toMatchObject({ kind: "unmeasured", missing: "wms", wms: { stock: { kind: "qbo_location_only" } } });
  expect(byKey.get("")).toMatchObject({ kind: "only_wms", wms: { sku: "" } });
  const kinds = new Map<string, number>();
  for (const row of report.rows) kinds.set(row.kind, (kinds.get(row.kind) ?? 0) + 1);
  expect(Object.fromEntries(kinds)).toEqual({
    ambiguous: 2,
    differs: 1,
    equal: 1,
    not_stock: 1,
    only_qbo: 30_002,
    only_wms: 36_939,
    qbo_no_sku: 1,
    unmeasured: 29_992,
  });

  const largest = new Map<string, number>();
  for (const reply of replies) {
    largest.set(reply.kind, Math.max(largest.get(reply.kind) ?? 0, reply.bytes));
    expect(reply.bytes).toBeLessThanOrEqual(READ_REPLY_BYTE_LIMIT);
    expect(reply.rows).toBeLessThanOrEqual(READ_CATALOG_PAGE_SIZE);
  }
  console.info("[67k read] pages", replies.length, "largest reply bytes", Object.fromEntries(largest));
  const readCalls = calls.slice(callsBefore);
  expect(readCalls).toHaveLength(ITEMS / 1000 + 3);
  expect(readCalls.every((call) => call.url !== INTUIT.token && call.init?.method === "GET")).toBe(true);
  expect(await warehouseDump(t)).toEqual(before);
}, 300_000);

test("a source that ends on a full page finishes on the next empty page, and an empty company is complete", async () => {
  const t = convexTest(schema, modules).withIdentity(STAFF);
  await t.run(async (ctx) => {
    for (let index = 0; index < 1000; index += 1) {
      await ctx.db.insert("skus", { sku: `S-${index}`, title: "T", slug: `s-${index}`, distributionClass: "otc", status: "active" });
    }
  });
  tokenQueue.push(() => grantResponse());
  companyQueue.push(() => companyResponse());
  await connect(t);
  itemServer = serveItems(Array.from({ length: 2000 }, (_, index) => inventoryItem(String(index + 1))));
  const full = await readAll(t);
  expect(full.outcome).toMatchObject({ kind: "complete", report: { qbo: { items: 2000, pages: 3 }, wms: { skus: 1000, pages: 3 } } });
  expect(full.replies.filter((reply) => reply.kind === "skus").map((reply) => reply.rows)).toEqual([1000, 0]);
  expect(full.replies.find((reply) => reply.kind === "qbo_last")?.rows).toBe(0);

  itemServer = serveItems([]);
  expect((await readAll(t)).outcome).toMatchObject({ kind: "complete", report: { qbo: { items: 0, pages: 1, countAtEnd: 0 } } });
});

test("a missing Item list counts as empty, so a nonzero count makes the read stop", async () => {
  const t = convexTest(schema, modules).withIdentity(STAFF);
  tokenQueue.push(() => grantResponse());
  companyQueue.push(() => companyResponse());
  await connect(t);
  itemQueue.push(() => countResponse(2));
  itemQueue.push((url) => itemsPage([], url));
  itemQueue.push(() => countResponse(2));
  expect((await readAll(t)).outcome).toEqual({ kind: "stopped", stop: { kind: "save_refused", reason: "count_mismatch" } });
});

test("a page that cannot be read, a repeated item, or a count that moved stops the whole read with no rows", async () => {
  const t = convexTest(schema, modules).withIdentity(STAFF);
  tokenQueue.push(() => grantResponse());
  companyQueue.push(() => companyResponse());
  await connect(t);
  const items = Array.from({ length: 3000 }, (_, index) => inventoryItem(String(index + 1)));

  itemServer = serveItems(items);
  itemQueue.push(() => countResponse(3000));
  itemQueue.push((url) => itemsPage(items.slice(0, 1000), url));
  itemQueue.push((url) => itemsPage(items.slice(999, 1999), url));
  expect((await readAll(t)).outcome).toEqual({ kind: "stopped", stop: { kind: "save_refused", reason: "duplicate_id" } });

  itemServer = serveItems([...items, inventoryItem("3001")]);
  itemQueue.push(() => countResponse(3000));
  itemQueue.push((url) => itemsPage(items.slice(0, 1000), url));
  itemQueue.push((url) => itemsPage(items.slice(1000, 2000), url));
  itemQueue.push((url) => itemsPage(items.slice(2000, 3000), url));
  itemQueue.push((url) => itemsPage([], url));
  expect((await readAll(t)).outcome).toEqual({ kind: "stopped", stop: { kind: "save_refused", reason: "count_mismatch" } });

  itemServer = serveItems(items);
  itemQueue.push(() => countResponse(3000));
  itemQueue.push((url) => itemsPage(items.slice(0, 1000), url));
  itemQueue.push(
    () => new Response(JSON.stringify({ QueryResponse: { Item: items.slice(1000, 2000) } }), { status: 200 }),
  );
  expect((await readAll(t)).outcome).toEqual({ kind: "stopped", stop: { kind: "malformed_response", page: 1 } });
});

test("a late provider outage stops the read after its retries, and a single blip is retried", async () => {
  const t = convexTest(schema, modules).withIdentity(STAFF);
  tokenQueue.push(() => grantResponse());
  companyQueue.push(() => companyResponse());
  await connect(t);
  const items = Array.from({ length: 3000 }, (_, index) => inventoryItem(String(index + 1)));
  const down = () => new Response("{}", { status: 503, headers: { intuit_tid: "tid-down" } });
  itemServer = serveItems(items);

  itemQueue.push(() => countResponse(3000));
  itemQueue.push((url) => itemsPage(items.slice(0, 1000), url));
  itemQueue.push((url) => itemsPage(items.slice(1000, 2000), url));
  itemQueue.push(down, down, down);
  const outage = await readAll(t);
  expect(outage.outcome).toEqual({
    kind: "stopped",
    stop: { kind: "provider_failed", stage: "api", failure: "unavailable", status: 503, faultCode: null, intuitTid: "tid-down" },
  });
  expect(outage.waits).toEqual([1_000, 3_000]);

  itemQueue.push(() => countResponse(3000));
  itemQueue.push((url) => itemsPage(items.slice(0, 1000), url));
  itemQueue.push(down);
  const blip = await readAll(t);
  expect(blip.outcome).toMatchObject({ kind: "complete", report: { qbo: { items: 3000 } } });
  expect(blip.waits).toEqual([1_000]);

  itemQueue.push(() => countResponse(3000));
  itemQueue.push(
    () =>
      new Response(JSON.stringify({ Fault: { Error: [{ Message: "Bad query", code: "4000" }], type: "ValidationFault" } }), {
        status: 400,
        headers: { intuit_tid: "tid-bad" },
      }),
  );
  const refused = await readAll(t);
  expect(refused.outcome).toMatchObject({ kind: "stopped", stop: { kind: "provider_failed", failure: "refused", faultCode: "4000" } });
  expect(refused.waits).toEqual([]);
});

test("a 401 in the middle of a read refreshes once and continues from the same page", async () => {
  const t = convexTest(schema, modules).withIdentity(STAFF);
  tokenQueue.push(() => grantResponse());
  companyQueue.push(() => companyResponse());
  await connect(t);
  const items = Array.from({ length: 1500 }, (_, index) => inventoryItem(String(index + 1)));
  itemServer = serveItems(items);
  itemQueue.push(() => countResponse(1500));
  itemQueue.push((url) => itemsPage(items.slice(0, 1000), url));
  itemQueue.push(() => new Response("{}", { status: 401 }));
  tokenQueue.push(() => grantResponse("mock-access-token-2", "mock-refresh-token-2"));
  expect((await readAll(t)).outcome).toMatchObject({ kind: "complete", report: { qbo: { items: 1500, pages: 2 } } });
  expect(tokenCalls()).toBe(2);
  const pages = calls.filter((call) => call.url.includes("STARTPOSITION"));
  expect(pages.map((call) => new URL(call.url).searchParams.get("query")?.match(/STARTPOSITION (\d+)/)?.[1])).toEqual(["1", "1001", "1001"]);
  expect(new Headers(pages.at(-1)?.init?.headers).get("authorization")).toBe("Bearer mock-access-token-2");
  expect((await connection(t))?.generation).toBe(2);
});

test("a reconnect to another company or environment stops the read before the next QuickBooks call", async () => {
  const t = convexTest(schema, modules).withIdentity(STAFF);
  tokenQueue.push(() => grantResponse());
  companyQueue.push(() => companyResponse());
  await connect(t);
  itemServer = serveItems(Array.from({ length: 2500 }, (_, index) => inventoryItem(String(index + 1))));
  const start = await startRead(t);
  if (start.kind !== "started") throw new Error("read did not start");
  const first = await pageVia(t, start.cursors.qbo);
  if (first.kind !== "qbo") throw new Error("expected a QuickBooks page");
  const other = realm("2222222222");
  const sealed = await vaultFor(IntuitApp.from(CLIENT_ID, CLIENT_SECRET)).seal(
    { accessToken: "other-access", refreshToken: "other-refresh" },
    { orgId: ACTOR.orgId, realmId: other, environment: "sandbox" },
  );
  await t.mutation(internal.qboConnection.storeGrant, {
    orgId: ACTOR.orgId,
    userId: ACTOR.userId,
    environment: "sandbox",
    realmId: other,
    tokens: { sealed, accessExpiresAt: Date.now() + 3_600_000, refreshExpiresAt: Date.now() + 86_400_000 },
  });
  const before = calls.length;
  expect(await pageVia(t, first.next)).toEqual({ kind: "stopped", stop: { kind: "connection_changed" } });
  expect(calls).toHaveLength(before);

  useProduction();
  const mismatch = await post(t, { op: "inventory_page", environment: "sandbox", cursor: first.next });
  expect(mismatch.status).toBe(409);
  expect(await pageVia(t, first.next, { environment: "production" })).toEqual({ kind: "stopped", stop: { kind: "bad_cursor" } });
  expect(calls).toHaveLength(before);
});

test("a reconnect after QuickBooks finishes invalidates the remaining WMS pages", async () => {
  const t = convexTest(schema, modules).withIdentity(STAFF);
  tokenQueue.push(() => grantResponse());
  companyQueue.push(() => companyResponse());
  await connect(t);
  itemServer = serveItems([]);
  const start = await startRead(t);
  if (start.kind !== "started") throw new Error("read did not start");
  expect((await pageVia(t, start.cursors.qbo)).kind).toBe("qbo_last");
  await t.mutation(internal.qboConnection.storeGrant, {
    orgId: ACTOR.orgId, userId: ACTOR.userId, environment: "sandbox", realmId: "2222222222",
    tokens: { sealed: "new-company", accessExpiresAt: Date.now() + 3_600_000, refreshExpiresAt: Date.now() + 86_400_000 },
  });
  const before = calls.length;
  for (const source of ["levels", "skus"] as const) {
    expect(await pageVia(t, start.cursors[source])).toEqual({ kind: "stopped", stop: { kind: "connection_changed" } });
  }
  expect(calls).toHaveLength(before);
});

test("a reconnect during the final QuickBooks page discards that page", async () => {
  const t = convexTest(schema, modules).withIdentity(STAFF);
  tokenQueue.push(() => grantResponse());
  companyQueue.push(() => companyResponse());
  await connect(t);
  itemServer = serveItems([]);
  const start = await startRead(t);
  if (start.kind !== "started") throw new Error("read did not start");
  itemServer = async (url) => {
    if ((url.searchParams.get("query") ?? "").includes("STARTPOSITION")) {
      await t.mutation(internal.qboConnection.storeGrant, {
        orgId: ACTOR.orgId, userId: ACTOR.userId, environment: "sandbox", realmId: "2222222222",
        tokens: { sealed: "new-company", accessExpiresAt: Date.now() + 3_600_000, refreshExpiresAt: Date.now() + 86_400_000 },
      });
      return itemsPage([], url);
    }
    return countResponse(0);
  };
  expect(await pageVia(t, start.cursors.qbo)).toEqual({ kind: "stopped", stop: { kind: "connection_changed" } });
});

test("a forged, foreign, expired, or exhausted cursor reads nothing", async () => {
  const t = convexTest(schema, modules).withIdentity(STAFF);
  await seedWarehouse(t);
  tokenQueue.push(() => grantResponse());
  companyQueue.push(() => companyResponse());
  await connect(t);
  itemQueue.push(() => countResponse(1));
  const start = await startRead(t);
  if (start.kind !== "started") throw new Error("read did not start");
  const before = calls.length;
  const [payload = "", signature = ""] = start.cursors.skus.split(".");
  const bad = { kind: "stopped", stop: { kind: "bad_cursor" } };
  expect(await pageVia(t, `${payload}x.${signature}`)).toEqual(bad);
  expect(await pageVia(t, start.cursors.skus, { actor: { userId: "user_b", orgId: ACTOR.orgId } })).toEqual(bad);
  expect(await pageVia(t, start.cursors.qbo, { actor: { userId: ACTOR.userId, orgId: "org_b" } })).toEqual(bad);
  const malformed = await post(t, { op: "inventory_page", environment: "sandbox", cursor: "not a cursor" });
  expect(await malformed.json()).toEqual({ error: "malformed" });

  const key = await deriveBridgeKey(CLIENT_ID, CLIENT_SECRET);
  const read = { userId: ACTOR.userId, orgId: ACTOR.orgId, environment: "sandbox" as const, realmId: REALM, startedAt: Date.now(), expiresAt: Date.now() + 60_000 };
  const exhausted = await sealCursor(key, { read, source: "skus", page: READ_PAGE_LIMIT, after: null });
  expect(await pageVia(t, exhausted)).toEqual({ kind: "stopped", stop: { kind: "page_limit", source: "skus", limit: READ_PAGE_LIMIT } });
  const lapsed = await sealCursor(key, { read: { ...read, expiresAt: Date.now() - 1 }, source: "qbo", page: 0, start: 1, saveId: "save-1" });
  expect(await pageVia(t, lapsed)).toEqual({ kind: "stopped", stop: { kind: "expired" } });

  vi.spyOn(Date, "now").mockReturnValue(start.expiresAt);
  expect(await pageVia(t, start.cursors.levels)).toEqual({ kind: "stopped", stop: { kind: "expired" } });
  expect(calls).toHaveLength(before);
});

test("a page keeps its rows under the byte budget, and a row that cannot fit stops the read", async () => {
  const t = convexTest(schema, modules).withIdentity(STAFF);
  await t.run(async (ctx) => {
    for (let index = 0; index < 12; index += 1) {
      await ctx.db.insert("skus", { sku: `BIG-${index}`, title: "€".repeat(100_000), slug: `big-${index}`, distributionClass: "otc", status: "active" });
    }
  });
  tokenQueue.push(() => grantResponse());
  companyQueue.push(() => companyResponse());
  await connect(t);
  const long = (id: string) => ({ ...inventoryItem(id), Name: "名".repeat(100), FullyQualifiedName: `${"部".repeat(300)}:${"名".repeat(100)}`, Sku: `S${id}` });
  const items = Array.from({ length: 2400 }, (_, index) => long(String(index + 1)));
  itemServer = serveItems(items);
  const { outcome, replies } = await readAll(t);
  expect(outcome).toMatchObject({ kind: "complete", report: { wms: { skus: 12 }, qbo: { items: 2400 } } });
  expect(replies.every((reply) => reply.bytes <= READ_REPLY_BYTE_LIMIT)).toBe(true);
  expect(replies.filter((reply) => reply.kind === "skus").map((reply) => reply.rows)).toEqual([3, 3, 3, 3]);
  const starts = calls
    .map((call) => new URL(call.url).searchParams.get("query")?.match(/STARTPOSITION (\d+)/)?.[1])
    .filter((start) => start !== undefined)
    .map(Number);
  expect(starts[0]).toBe(1);
  expect(starts.length).toBeGreaterThan(3);
  const qboRows = replies.filter((reply) => reply.kind === "qbo" || reply.kind === "qbo_last").map((reply) => reply.rows);
  expect(qboRows.reduce((sum, rows) => sum + rows, 0)).toBe(2400);
  expect(starts.slice(1)).toEqual(qboRows.slice(0, -1).map((_, index) => 1 + qboRows.slice(0, index + 1).reduce((sum, rows) => sum + rows, 0)));

  await t.run(async (ctx) => {
    await ctx.db.insert("skus", { sku: "HUGE", title: "x".repeat(READ_PAGE_BYTE_BUDGET), slug: "huge", distributionClass: "otc", status: "active" });
  });
  itemServer = serveItems([]);
  expect((await readAll(t)).outcome).toEqual({ kind: "stopped", stop: { kind: "page_too_large", source: "skus", page: 4 } });
});

test("a read without a usable connection or a valid signature starts nothing", async () => {
  const t = convexTest(schema, modules).withIdentity(STAFF);
  expect(await startRead(t)).toEqual({ kind: "stopped", stop: { kind: "not_connected" } });
  const forged = await post(t, { op: "inventory_start", environment: "sandbox" }, { secret: "other-secret" });
  expect(forged.status).toBe(401);

  tokenQueue.push(() => grantResponse());
  companyQueue.push(() => companyResponse());
  await connect(t);
  const before = calls.length;
  await t.run(async (ctx) => {
    const row = await ctx.db.query("qboConnections").first();
    if (!row || row.credential.kind !== "usable") throw new Error("missing credential");
    await ctx.db.patch(row._id, { credential: { ...row.credential, kind: "rejected", at: Date.now(), by: "api" } });
  });
  expect(await startRead(t)).toEqual({ kind: "stopped", stop: { kind: "reconnect_required", reason: "access_rejected" } });
  expect(calls).toHaveLength(before);
});

test("an update saves the QuickBooks read, and a visit compares it with the current WMS without calling Intuit", async () => {
  const t = convexTest(schema, modules).withIdentity(STAFF);
  await seedWarehouse(t);
  await seedCatalog(t);
  tokenQueue.push(() => grantResponse());
  companyQueue.push(() => companyResponse());
  await connect(t);
  const items = Array.from({ length: 2000 }, (_, index) => ({ ...inventoryItem(String(index + 1)), Sku: `FILL-${index}` }));
  items[0] = { ...inventoryItem("1"), Sku: "MASK-3", QtyOnHand: 10 };
  itemServer = serveItems(items);

  const update = await readAll(t);
  if (update.outcome.kind !== "complete") throw new Error(`update did not complete: ${JSON.stringify(update.outcome)}`);
  expect(update.outcome.report.qboSource).toEqual({ kind: "refresh" });
  expect(rowFor(update.outcome.report.rows, "mask-3")).toMatchObject({ kind: "equal" });

  await t.run(async (ctx) => {
    const mask = await ctx.db.query("skus").withIndex("by_sku", (q) => q.eq("sku", "MASK-3")).unique();
    const level = mask ? await ctx.db.query("inventoryLevels").withIndex("by_sku", (q) => q.eq("skuId", mask._id)).first() : null;
    if (!level) throw new Error("seeded stock missing");
    await ctx.db.patch(level._id, { onHand: 7 });
  });
  const before = await warehouseDump(t);
  const intuitCalls = calls.length;
  const visit = await readAll(t, "inventory_saved");
  if (visit.outcome.kind !== "complete") throw new Error(`visit did not complete: ${JSON.stringify(visit.outcome)}`);
  expect(calls).toHaveLength(intuitCalls);
  expect(visit.outcome.report.qboSource).toEqual({ kind: "saved", finishedAt: expect.any(Number) });
  expect(visit.outcome.report.qbo).toMatchObject({ items: 2000, countAtEnd: 2000 });
  expect(rowFor(visit.outcome.report.rows, "mask-3")).toMatchObject({ kind: "differs", difference: "3" });
  expect(await warehouseDump(t)).toEqual(before);
  expect(await saveCounts(t)).toEqual({ open: 0, current: 1, retained: 0, failed: 0, items: 2000 });
});

test("a failed or inconsistent update leaves the saved read in place", async () => {
  const t = convexTest(schema, modules).withIdentity(STAFF);
  tokenQueue.push(() => grantResponse());
  companyQueue.push(() => companyResponse());
  await connect(t);
  const first = Array.from({ length: 2000 }, (_, index) => inventoryItem(String(index + 1)));
  itemServer = serveItems(first);
  expect((await readAll(t)).outcome.kind).toBe("complete");

  const down = () => new Response("{}", { status: 503 });
  itemServer = serveItems([...first, inventoryItem("2001")]);
  itemQueue.push(() => countResponse(2001), (url) => itemsPage(first.slice(0, 1000), url), down, down, down);
  expect((await readAll(t)).outcome).toMatchObject({ kind: "stopped", stop: { kind: "provider_failed" } });

  itemQueue.push(() => countResponse(2001));
  itemQueue.push((url) => itemsPage(first.slice(0, 1000), url), (url) => itemsPage(first.slice(1000), url));
  itemQueue.push((url) => itemsPage([], url), () => countResponse(2001));
  expect((await readAll(t)).outcome).toEqual({ kind: "stopped", stop: { kind: "save_refused", reason: "count_mismatch" } });

  const visit = await readAll(t, "inventory_saved");
  expect(visit.outcome).toMatchObject({ kind: "complete", report: { qbo: { items: 2000 } } });
  expect(await saveCounts(t)).toMatchObject({ open: 1, current: 1, failed: 1 });
});

test("a retried page replays the saved page without calling Intuit, and a skipped page reads and writes nothing", async () => {
  const t = convexTest(schema, modules).withIdentity(STAFF);
  tokenQueue.push(() => grantResponse());
  companyQueue.push(() => companyResponse());
  await connect(t);
  const items = Array.from({ length: 2500 }, (_, index) => inventoryItem(String(index + 1)));
  itemServer = serveItems(items);
  const start = await startRead(t);
  if (start.kind !== "started") throw new Error("update did not start");
  const first = await pageVia(t, start.cursors.qbo);
  if (first.kind !== "qbo") throw new Error("first page did not arrive");
  const afterFirst = calls.length;
  itemServer = serveItems(items.map((item) => ({ ...item, Name: "changed" })));
  expect(await pageVia(t, start.cursors.qbo)).toEqual(first);
  expect(calls).toHaveLength(afterFirst);

  const key = await deriveBridgeKey(CLIENT_ID, CLIENT_SECRET);
  const skipped = await sealCursor(key, { ...cursorPayload(start.cursors.qbo), page: 2, start: 2001 });
  expect(await pageVia(t, skipped)).toEqual({ kind: "stopped", stop: { kind: "save_refused", reason: "out_of_order" } });
  expect(calls).toHaveLength(afterFirst);
  expect(await saveCounts(t)).toEqual({ open: 1, current: 0, retained: 0, failed: 0, items: 1000 });
});

test("a saved read is served only for the company and environment it came from", async () => {
  const t = convexTest(schema, modules).withIdentity(STAFF);
  tokenQueue.push(() => grantResponse());
  companyQueue.push(() => companyResponse());
  await connect(t);
  expect(await startRead(t, ACTOR, "inventory_saved")).toEqual({ kind: "stopped", stop: { kind: "no_saved_read" } });
  itemServer = serveItems([inventoryItem("1")]);
  expect((await readAll(t)).outcome.kind).toBe("complete");

  const grant = (realmId: string, environment: "sandbox" | "production") =>
    t.mutation(internal.qboConnection.storeGrant, {
      orgId: ACTOR.orgId,
      userId: ACTOR.userId,
      environment,
      realmId,
      tokens: { sealed: "unused", accessExpiresAt: Date.now() + 3_600_000, refreshExpiresAt: Date.now() + 86_400_000 },
    });
  await grant("2222222222", "sandbox");
  expect(await startRead(t, ACTOR, "inventory_saved")).toEqual({ kind: "stopped", stop: { kind: "no_saved_read" } });
  await grant(REALM, "production");
  expect(await startRead(t, ACTOR, "inventory_saved")).toEqual({ kind: "stopped", stop: { kind: "environment_changed" } });
  await grant(REALM, "sandbox");
  const back = await readAll(t, "inventory_saved");
  expect(back.outcome).toMatchObject({ kind: "complete", report: { realmId: REALM, qbo: { items: 1 } } });
  expect(calls.filter((call) => call.url.includes("/query?"))).toHaveLength(3);
});

test("a replaced or abandoned save is swept after its grace period, and the current save stays", async () => {
  const t = convexTest(schema, modules).withIdentity(STAFF);
  tokenQueue.push(() => grantResponse());
  companyQueue.push(() => companyResponse());
  await connect(t);
  itemServer = serveItems(Array.from({ length: 1200 }, (_, index) => inventoryItem(String(index + 1))));
  expect((await readAll(t)).outcome.kind).toBe("complete");
  expect((await readAll(t)).outcome.kind).toBe("complete");
  expect((await startRead(t)).kind).toBe("started");
  expect(await saveCounts(t)).toEqual({ open: 1, current: 1, retained: 1, failed: 0, items: 2400 });

  await t.mutation(internal.qboSaved.sweep, {});
  expect(await saveCounts(t)).toEqual({ open: 1, current: 1, retained: 1, failed: 0, items: 2400 });
  const now = Date.now();
  vi.spyOn(Date, "now").mockReturnValue(now + READ_TTL_MS + SAVE_GRACE_MS + 5_000);
  for (let pass = 0; pass < 4; pass += 1) await t.mutation(internal.qboSaved.sweep, {});
  expect(await saveCounts(t)).toEqual({ open: 0, current: 1, retained: 0, failed: 0, items: 1200 });
  const chunks = await t.run(async (ctx) => (await ctx.db.query("qboSaveIdChunks").collect()).length);
  expect(chunks).toBe(1);
  const visit = await readAll(t, "inventory_saved");
  expect(visit.outcome).toMatchObject({ kind: "complete", report: { qbo: { items: 1200 } } });
});

type Reply = { kind: ReadPage["kind"]; bytes: number; rows: number };

async function startRead(
  t: Tester,
  actor: BridgeActor = ACTOR,
  op: "inventory_start" | "inventory_saved" = "inventory_start",
): Promise<ReadStart> {
  const response = await post(t, { op, environment: "sandbox" }, { actor });
  const reply = parseReply(op, await response.json());
  if (reply === null) throw new Error("start reply did not match the schema");
  return reply.start;
}

async function pageVia(
  t: Tester,
  cursor: string,
  options: { actor?: BridgeActor; environment?: "sandbox" | "production"; replies?: Reply[] } = {},
): Promise<ReadPage> {
  const response = await post(t, { op: "inventory_page", environment: options.environment ?? "sandbox", cursor }, { actor: options.actor });
  const text = await response.text();
  expect(response.status).toBe(200);
  const reply = parseReply("inventory_page", JSON.parse(text));
  if (reply === null) throw new Error(`page reply did not match the schema: ${text.slice(0, 300)}`);
  const page = reply.page;
  const rows = page.kind === "levels" || page.kind === "skus" ? page.rows.length : page.kind === "stopped" ? 0 : page.items.length;
  options.replies?.push({ kind: page.kind, bytes: new TextEncoder().encode(text).length, rows });
  return page;
}

async function readAll(
  t: Tester,
  op: "inventory_start" | "inventory_saved" = "inventory_start",
): Promise<{ outcome: Collected<never>; replies: Reply[]; waits: number[] }> {
  const replies: Reply[] = [];
  const waits: number[] = [];
  const start = await startRead(t, ACTOR, op);
  if (start.kind !== "started") return { outcome: { kind: "stopped", stop: start.stop }, replies, waits };
  const outcome = await collectInventory<never>(
    start,
    async (cursor) => ({ kind: "page", page: await pageVia(t, cursor, { replies }) }),
    { wait: async (ms) => void waits.push(ms) },
  );
  replies.sort((left, right) => (left.kind < right.kind ? -1 : left.kind > right.kind ? 1 : 0));
  return { outcome, replies, waits };
}

function rowFor(rows: ReadonlyArray<{ kind: string; key?: string }>, key: string) {
  return rows.find((row) => row.key === key);
}

function cursorPayload(token: string) {
  const [payload = ""] = token.split(".");
  const parsed: unknown = JSON.parse(atob(payload.replaceAll("-", "+").replaceAll("_", "/")));
  if (typeof parsed !== "object" || parsed === null || !("source" in parsed) || parsed.source !== "qbo") {
    throw new Error("not a refresh cursor");
  }
  return parsed as Extract<ReadCursor, { source: "qbo" }>;
}

async function saveCounts(t: Tester) {
  return t.run(async (ctx) => {
    const saves = await ctx.db.query("qboSaves").collect();
    const count = (status: string) => saves.filter((save) => save.status === status).length;
    return {
      open: count("open"),
      current: count("current"),
      retained: count("retained"),
      failed: count("failed"),
      items: (await ctx.db.query("qboSavedItems").collect()).length,
    };
  });
}

function serveItems(all: QboItemJson[]): (url: URL) => Response {
  return (url) => {
    const statement = url.searchParams.get("query") ?? "";
    if (statement.startsWith("SELECT COUNT(*)")) return countResponse(all.length);
    const start = Number(/STARTPOSITION (\d+)/.exec(statement)?.[1]);
    const size = Number(/MAXRESULTS (\d+)/.exec(statement)?.[1]);
    return itemsPage(all.slice(start - 1, start - 1 + size), url);
  };
}

function fixtureSku(index: number): string {
  if (index === 999) return "DUP-W";
  if (index === 1000) return " dup-w";
  if (index === 5_000) return "";
  return `SKU-${index}`;
}

function fixtureTitle(index: number): string {
  const title = `Nitrile exam gloves ${index}, powder-free, ${["small", "medium", "large"][index % 3]}, 100 per box`;
  return index % 50 === 0 ? title.padEnd(197, "é") : title;
}

function fixtureItem(index: number): QboItemJson {
  const id = String(index + 1);
  if (index === 999 || index === 1000) return { ...inventoryItem(id), Sku: "QDUP", QtyOnHand: 1 };
  if (index === 10) return { ...inventoryItem(id), Sku: "sku-10", QtyOnHand: 4 };
  if (index === 20) return { ...inventoryItem(id), Sku: "SKU-20", QtyOnHand: 7 };
  if (index === 30) return { ...inventoryItem(id), Sku: "SKU-30", QtyOnHand: 99 };
  if (index === 40) return { ...inventoryItem(id), Sku: "SKU-40", Type: "Service", TrackQtyOnHand: false };
  if (index === 50) return { ...inventoryItem(id), QtyOnHand: 2 };
  if (index < 30_000) return { ...inventoryItem(id), Sku: `SKU-${index * 2 + 100}`, QtyOnHand: index % 3 === 0 ? undefined : index };
  if (index < 60_000) return { ...inventoryItem(id), Sku: `QONLY-${index}`, QtyOnHand: -index / 4 };
  return serviceItem(id);
}

function toQboItem(raw: QboItemJson): QboItem {
  return {
    id: raw.Id,
    name: raw.Name,
    fullName: raw.FullyQualifiedName,
    sku: raw.Sku !== undefined && raw.Sku.trim() !== "" ? raw.Sku : null,
    type: raw.Type,
    active: raw.Active,
    trackQtyOnHand: raw.TrackQtyOnHand,
    qtyOnHand: raw.QtyOnHand ?? null,
  };
}

function realm(value: string): RealmId {
  if (!isRealmId(value)) throw new Error("test realm is not a realm id");
  return value;
}

function useProduction() {
  process.env.INTUIT_ENVIRONMENT = "production";
  process.env.INTUIT_PROD_CLIENT_ID = CLIENT_ID;
  process.env.INTUIT_PROD_CLIENT_SECRET = CLIENT_SECRET;
}

function restore(name: string, value: string | undefined) {
  if (value === undefined) delete process.env[name];
  else process.env[name] = value;
}

function tokenCalls(): number {
  return calls.filter((call) => call.url === INTUIT.token).length;
}

function grantResponse(access = ACCESS, refresh = REFRESH): Response {
  return new Response(
    JSON.stringify({
      access_token: access,
      refresh_token: refresh,
      expires_in: 3600,
      x_refresh_token_expires_in: 8_640_000,
    }),
    { status: 200, headers: { "content-type": "application/json", intuit_tid: "tid-ok" } },
  );
}

function errorResponse(status: number, error: string): Response {
  return new Response(JSON.stringify({ error }), {
    status,
    headers: { "content-type": "application/json", intuit_tid: "tid-err" },
  });
}

function companyResponse(status = 200): Response {
  return new Response(
    JSON.stringify({ CompanyInfo: { CompanyName: "Sandbox Clinic", LegalName: "Sandbox Clinic LLC", Country: "US" } }),
    { status, headers: { "content-type": "application/json", intuit_tid: "tid-co" } },
  );
}

function toBase64Url(bytes: Uint8Array): string {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replaceAll("+", "-").replaceAll("/", "_").replaceAll("=", "");
}

async function post(
  t: Tester,
  request: BridgeRequest,
  options: { actor?: BridgeActor; secret?: string; issuedAt?: number; tamper?: boolean } = {},
): Promise<Response> {
  const key = await deriveBridgeKey(CLIENT_ID, options.secret ?? CLIENT_SECRET);
  const sealed = await sealEnvelope(key, {
    v: 1,
    issuedAt: options.issuedAt ?? Date.now(),
    actor: options.actor ?? ACTOR,
    request,
  });
  const body = options.tamper ? `${sealed.body} ` : sealed.body;
  return t.fetch("/qbo/bridge", {
    method: "POST",
    body,
    headers: { "content-type": "application/json", [QBO_SIGNATURE_HEADER]: sealed.signature },
  });
}

async function begin(t: Tester): Promise<string> {
  const response = await post(t, { op: "begin", environment: "sandbox", redirectUri: REDIRECT });
  const body: unknown = await response.json();
  if (typeof body !== "object" || body === null || !("authorizeUrl" in body) || typeof body.authorizeUrl !== "string") {
    throw new Error("begin failed");
  }
  const state = new URL(body.authorizeUrl).searchParams.get("state");
  if (state === null) throw new Error("begin omitted state");
  return state;
}

async function connect(t: Tester) {
  const state = await begin(t);
  const response = await post(t, { op: "complete", callback: { kind: "granted", state, code: CODE, realmId: REALM } });
  expect(await response.json()).toEqual({ outcome: "connected" });
}

async function counts(t: Tester) {
  return t.run(async (ctx) => ({
    authorizations: (await ctx.db.query("qboAuthorizations").collect()).length,
    connections: (await ctx.db.query("qboConnections").collect()).length,
  }));
}

async function connection(t: Tester) {
  return t.run(async (ctx) => ctx.db.query("qboConnections").first());
}

async function patchCredential(
  t: Tester,
  patch: { accessExpiresAt?: number; refreshExpiresAt?: number },
) {
  await t.run(async (ctx) => {
    const row = await ctx.db.query("qboConnections").first();
    if (!row || row.credential.kind === "lost") throw new Error("missing credential");
    await ctx.db.patch(row._id, { credential: { ...row.credential, ...patch } });
  });
}

async function seedWarehouse(t: Tester) {
  await t.run(async (ctx) => {
    const locationId = await ctx.db.insert("locations", {
      code: "main",
      name: "Main",
      kind: "warehouse",
      isDefault: true,
    });
    const skuId = await ctx.db.insert("skus", {
      sku: "GLV-1",
      title: "Gloves",
      slug: "gloves",
      distributionClass: "otc",
      status: "active",
      qbOnHand: 12,
      qboItemId: "77",
    });
    await ctx.db.insert("inventoryLevels", { skuId, locationId, onHand: 4, reserved: 1 });
    const clientId = await ctx.db.insert("clients", {
      slug: "north",
      name: "North",
      status: "active",
      listsOtc: true,
      listsProviderOnly: false,
      hideSupplierIdentity: false,
    });
    const storefrontId = await ctx.db.insert("storefronts", {
      slug: "north",
      name: "North",
      clientId,
      status: "active",
    });
    const orderId = await ctx.db.insert("fulfillmentOrders", {
      storefrontId,
      externalOrderId: "N-1",
      status: "received",
      shipToName: "Ada",
      shipToAddress1: "1 Main",
      shipToCity: "Austin",
      shipToState: "TX",
      shipToPostcode: "78701",
      shipToCountry: "US",
      wholesaleTotal: 10,
    });
    await ctx.db.insert("fulfillmentLines", {
      orderId,
      skuId,
      quantity: 1,
      wholesaleUnitPrice: 10,
      qbOnHandAtOrder: 12,
    });
  });
}

async function warehouseDump(t: Tester) {
  return t.run(async (ctx) => ({
    skus: await ctx.db.query("skus").collect(),
    inventoryLevels: await ctx.db.query("inventoryLevels").collect(),
    inventoryMovements: await ctx.db.query("inventoryMovements").collect(),
    fulfillmentOrders: await ctx.db.query("fulfillmentOrders").collect(),
    fulfillmentLines: await ctx.db.query("fulfillmentLines").collect(),
    procurementTasks: await ctx.db.query("procurementTasks").collect(),
    customerInvoices: await ctx.db.query("customerInvoices").collect(),
    shipments: await ctx.db.query("shipments").collect(),
  }));
}

type QboItemJson = {
  Id: string;
  Name: string;
  FullyQualifiedName: string;
  Sku?: string;
  Type: string;
  Active: boolean;
  TrackQtyOnHand: boolean;
  QtyOnHand?: number;
  SyncToken: string;
};

function inventoryItem(id: string): QboItemJson {
  return {
    Id: id,
    Name: `Item ${id}`,
    FullyQualifiedName: `Item ${id}`,
    Type: "Inventory",
    Active: true,
    TrackQtyOnHand: true,
    QtyOnHand: 0,
    SyncToken: "0",
  };
}

function serviceItem(id: string): QboItemJson {
  return { Id: id, Name: `Service ${id}`, FullyQualifiedName: `Service ${id}`, Type: "Service", Active: true, TrackQtyOnHand: false, SyncToken: "0" };
}

function countResponse(totalCount: number): Response {
  return new Response(JSON.stringify({ QueryResponse: { totalCount }, time: "2026-11-07T12:00:00Z" }), {
    status: 200,
    headers: { "content-type": "application/json", intuit_tid: "tid-count" },
  });
}

function itemsPage(items: QboItemJson[], url: URL): Response {
  const start = Number(url.searchParams.get("query")?.match(/STARTPOSITION (\d+)/)?.[1]);
  const queryResponse = items.length === 0 ? {} : { Item: items, startPosition: start, maxResults: items.length };
  return new Response(JSON.stringify({ QueryResponse: queryResponse, time: "2026-11-07T12:00:00Z" }), {
    status: 200,
    headers: { "content-type": "application/json", intuit_tid: "tid-page" },
  });
}

async function seedCatalog(t: Tester) {
  await t.run(async (ctx) => {
    const main = (await ctx.db.query("locations").first())?._id;
    if (!main) throw new Error("seed the warehouse first");
    const qbo = await ctx.db.insert("locations", { code: "QBO", name: "QuickBooks", kind: "qbo", isDefault: false });
    const sku = (code: string, status: "active" | "archived" = "active") =>
      ctx.db.insert("skus", { sku: code, title: code, slug: code.toLowerCase(), distributionClass: "otc", status });
    await sku("GAU-2");
    const mask = await sku("MASK-3");
    await ctx.db.insert("inventoryLevels", { skuId: mask, locationId: main, onHand: 10, reserved: 0 });
    const archived = await sku("ARCH-9", "archived");
    await ctx.db.insert("inventoryLevels", { skuId: archived, locationId: main, onHand: 0, reserved: 0 });
    await sku("DUP-1");
    const mirrored = await sku("QBO-LOC");
    await ctx.db.insert("inventoryLevels", { skuId: mirrored, locationId: qbo, onHand: 99, reserved: 0 });
  });
}

test("a scheduled read saves every item as the current read without a browser", async () => {
  vi.useFakeTimers();
  try {
    const t = convexTest(schema, modules).withIdentity(STAFF);
    tokenQueue.push(() => grantResponse());
    companyQueue.push(() => companyResponse());
    await connect(t);
    itemServer = serveItems(Array.from({ length: 2000 }, (_, index) => inventoryItem(String(index + 1))));

    expect(await t.mutation(internal.syncs.requestQbo, { actor: ACTOR })).toEqual({ kind: "started", mode: "full" });
    expect(await t.mutation(internal.syncs.requestQbo, { actor: ACTOR })).toEqual({ kind: "running", mode: "full" });
    await t.finishAllScheduledFunctions(vi.runAllTimers);

    expect(await saveCounts(t)).toMatchObject({ open: 0, current: 1, failed: 0, items: 2000 });
    const status = await t.query(api.syncs.status, {});
    expect(status.qbo.run).toBeNull();
    expect(status.qbo.last).toMatchObject({ outcome: "ok", processed: 2000, pages: 3 });
  } finally {
    vi.useRealTimers();
  }
});

test("a scheduled read that loses an item fails and keeps no partial read as current", async () => {
  vi.useFakeTimers();
  try {
    const t = convexTest(schema, modules).withIdentity(STAFF);
    tokenQueue.push(() => grantResponse());
    companyQueue.push(() => companyResponse());
    await connect(t);
    const items = Array.from({ length: 1500 }, (_, index) => inventoryItem(String(index + 1)));
    const serve = serveItems(items);
    itemServer = (url) => {
      const statement = url.searchParams.get("query") ?? "";
      return statement.startsWith("SELECT COUNT(*)") && calls.length > 4 ? countResponse(1501) : serve(url);
    };

    await t.mutation(internal.syncs.requestQbo, { actor: ACTOR });
    await t.finishAllScheduledFunctions(vi.runAllTimers);

    expect(await saveCounts(t)).toMatchObject({ open: 0, current: 0 });
    const status = await t.query(api.syncs.status, {});
    expect(status.qbo.last).toMatchObject({ outcome: "failed", message: "QuickBooks read stopped: count mismatch." });
  } finally {
    vi.useRealTimers();
  }
});

test("a scheduled read without a connection fails with a reason and frees the next run", async () => {
  vi.useFakeTimers();
  try {
    const t = convexTest(schema, modules).withIdentity(STAFF);
    await t.mutation(internal.syncs.requestQbo, { actor: ACTOR });
    await t.finishAllScheduledFunctions(vi.runAllTimers);
    const status = await t.query(api.syncs.status, {});
    expect(status.qbo).toMatchObject({ run: null, last: { outcome: "failed", message: "QuickBooks is not connected on this deployment." } });
    expect(await t.mutation(internal.syncs.requestQbo, { actor: ACTOR })).toEqual({ kind: "started", mode: "full" });
  } finally {
    vi.useRealTimers();
  }
});

test("a slow scheduled read hands off to a fresh action and still saves every item once", async () => {
  vi.useFakeTimers();
  try {
    const t = convexTest(schema, modules).withIdentity(STAFF);
    tokenQueue.push(() => grantResponse());
    companyQueue.push(() => companyResponse());
    await connect(t);
    const serve = serveItems(Array.from({ length: 3000 }, (_, index) => inventoryItem(String(index + 1))));
    itemServer = (url) => {
      vi.setSystemTime(Date.now() + 150_000);
      return serve(url);
    };

    await t.mutation(internal.syncs.requestQbo, { actor: ACTOR });
    for (let step = 0; step < 10 && (await t.query(api.syncs.status, {})).qbo.run !== null; step += 1) {
      vi.advanceTimersByTime(1);
      await t.finishInProgressScheduledFunctions();
    }

    expect(await saveCounts(t)).toMatchObject({ open: 0, current: 1, items: 3000 });
    expect((await t.query(api.syncs.status, {})).qbo.last).toMatchObject({ outcome: "ok", processed: 3000, pages: 4 });
  } finally {
    vi.useRealTimers();
  }
});

test("opening on-hand comes from the saved read for exact single matches, links the item, and queues nothing for QuickBooks", async () => {
  vi.useFakeTimers();
  try {
    const t = convexTest(schema, modules).withIdentity(STAFF);
    tokenQueue.push(() => grantResponse());
    companyQueue.push(() => companyResponse());
    await connect(t);
    const item = (id: string, sku: string, qty: number): QboItemJson => ({ ...inventoryItem(id), Sku: sku, QtyOnHand: qty });
    itemServer = serveItems([
      item("1", "GLV-1", 12),
      item("2", "MASK-2", 0),
      item("3", "gau-3", 5),
      item("4", "NEG-4", -2),
      item("5", "HALF-5", 1.5),
      item("6", "COUNTED-6", 40),
      item("7", "LINKED-7", 3),
      item("8", "DUP-8", 4),
      item("9", "DUP-8", 4),
      item("10", "QBO-ONLY", 1),
    ]);
    const ids = await t.run(async (ctx) => {
      const main = await ctx.db.insert("locations", { code: "MAIN", name: "Main", kind: "warehouse", isDefault: true });
      const sku = (code: string, extra: { qboItemId?: string } = {}) =>
        ctx.db.insert("skus", { sku: code, title: code, slug: code.toLowerCase(), distributionClass: "otc", status: "active", ...extra });
      const glove = await sku("GLV-1");
      const mask = await sku("MASK-2");
      for (const code of ["GAU-3", "NEG-4", "HALF-5", "DUP-8", "WMS-ONLY"]) await sku(code);
      await sku("LINKED-7", { qboItemId: "99" });
      const counted = await sku("COUNTED-6");
      await ctx.db.insert("inventoryLevels", { skuId: counted, locationId: main, onHand: 7, reserved: 0 });
      return { glove, mask, counted };
    });
    await t.mutation(internal.syncs.requestQbo, { actor: ACTOR });
    await t.finishAllScheduledFunctions(vi.runAllTimers);

    const dry = await t.action(internal.openingStock.run, { dryRun: true });
    expect(dry).toMatchObject({
      eligible: 2,
      eligibleWithStock: 1,
      eligibleUnits: 12,
      skipped: { skuTextDiffers: 1, linkedElsewhere: 1, unknownLocation: 0, negative: 1, fractional: 1 },
      applied: null,
    });
    expect(await t.run(async (ctx) => (await ctx.db.query("inventoryLevels").collect()).length)).toBe(1);

    const first = await t.action(internal.openingStock.run, { dryRun: false });
    expect(first.applied).toEqual({ set: 2, withStock: 1, units: 12, linked: 2, alreadyCounted: 0 });
    const after = await t.run(async (ctx) => {
      const level = async (skuId: Id<"skus">) =>
        (await ctx.db.query("inventoryLevels").withIndex("by_sku", (q) => q.eq("skuId", skuId)).unique())?.onHand ?? null;
      const glove = await ctx.db.get(ids.glove);
      return {
        glove: await level(ids.glove),
        mask: await level(ids.mask),
        counted: await level(ids.counted),
        link: { id: glove?.qboItemId, realm: glove?.qboItemCompany?.realmId, staffEdited: glove?.updatedAt !== undefined },
        notes: (await ctx.db.query("inventoryMovements").collect()).map((movement) => movement.note ?? ""),
        jobs: (await ctx.db.query("qboStockJobs").collect()).length,
      };
    });
    expect(after).toMatchObject({ glove: 12, mask: 0, counted: 7, link: { id: "1", realm: REALM, staffEdited: false }, jobs: 0 });
    expect(after.notes).toHaveLength(2);
    expect(after.notes.every((note) => note.startsWith("Opening on-hand from QuickBooks item"))).toBe(true);

    const again = await t.action(internal.openingStock.run, { dryRun: false });
    expect(again).toMatchObject({ eligible: 0, applied: { set: 0, linked: 0 } });
  } finally {
    vi.useRealTimers();
  }
});

test("forgetting one org's connection leaves the other org's connection to the same company", async () => {
  const t = convexTest(schema, modules).withIdentity(STAFF);
  tokenQueue.push(() => grantResponse());
  companyQueue.push(() => companyResponse());
  await connect(t);
  const other = await t.run(async (ctx) => {
    const row = await ctx.db.query("qboConnections").first();
    if (row === null) throw new Error("not connected");
    const { _id: _ignored, _creationTime: _created, ...fields } = row;
    await ctx.db.insert("qboConnections", { ...fields, orgId: "org_b" });
    return row.orgId;
  });
  expect(await t.query(internal.qboConnection.connectedOrg, {})).toEqual({ kind: "several" });

  expect(await t.mutation(internal.qboConnection.forget, { orgId: "org_b", realmId: "123" })).toEqual({ kind: "other_realm", realmId: REALM });
  expect(await t.mutation(internal.qboConnection.forget, { orgId: "org_b", realmId: REALM })).toMatchObject({ kind: "forgotten" });
  expect(await t.mutation(internal.qboConnection.forget, { orgId: "org_b", realmId: REALM })).toEqual({ kind: "none" });
  expect(await t.query(internal.qboConnection.connectedOrg, {})).toMatchObject({ kind: "one", orgId: other, realmId: REALM });
  expect(calls.some((call) => call.url.includes("revoke"))).toBe(false);
});
