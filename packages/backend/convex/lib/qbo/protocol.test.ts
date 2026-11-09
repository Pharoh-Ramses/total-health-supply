import { expect, test } from "vitest";

import {
  QBO_BRIDGE_MAX_SKEW_MS,
  READ_CURSOR_MAX_LENGTH,
  assertNoCredentialKeys,
  bytesToBase64Url,
  deriveBridgeKey,
  openCursor,
  openEnvelope,
  parseCallbackQuery,
  parseReply,
  resolveIntuitCredentials,
  sealCursor,
  sealEnvelope,
  type ReadCursor,
} from "./protocol";

const actor = { userId: "user", orgId: "org" };

test("parseCallbackQuery accepts one grant and rejects malformed input", () => {
  const state = bytesToBase64Url(new Uint8Array(32).fill(7));
  const granted = parseCallbackQuery(new URLSearchParams({ state, code: "abc", realmId: "123" }));
  expect(granted).toEqual({ kind: "granted", state, code: "abc", realmId: "123" });
  expect(parseCallbackQuery(new URLSearchParams({ state, error: "access_denied" }))).toEqual({
    kind: "declined",
    state,
    error: "access_denied",
  });
  expect(parseCallbackQuery(new URLSearchParams({ state, error: "invalid_scope" }))).toMatchObject({
    error: "invalid_scope",
  });
  expect(parseCallbackQuery(new URLSearchParams({ state, error: "server_error" }))).toMatchObject({ error: "other" });
  expect(parseCallbackQuery(new URLSearchParams({ error: "access_denied" }))).toEqual({ kind: "malformed", state: null });
  const duplicated = new URLSearchParams();
  duplicated.append("state", state);
  duplicated.append("state", state);
  duplicated.append("code", "abc");
  duplicated.append("realmId", "123");
  expect(parseCallbackQuery(duplicated)).toEqual({ kind: "malformed", state: null });
  expect(parseCallbackQuery(new URLSearchParams({ state, code: "abc", realmId: "abc" }))).toEqual({
    kind: "malformed",
    state,
  });
  expect(parseCallbackQuery(new URLSearchParams({ state, code: "x".repeat(513), realmId: "123" }))).toEqual({
    kind: "malformed",
    state,
  });
  expect(state).toMatch(/^[A-Za-z0-9_-]{43}$/);
});

test("openEnvelope verifies the raw body before it parses", async () => {
  const key = await deriveBridgeKey("test-client", "test-secret");
  const envelope = {
    v: 1 as const,
    issuedAt: 1_000,
    actor,
    request: { op: "status" as const },
  };
  const sealed = await sealEnvelope(key, envelope);
  expect(await openEnvelope(key, sealed.body, sealed.signature, 1_000)).toEqual({ ok: true, envelope });
  expect((await openEnvelope(key, sealed.body, null, 1_000)).ok).toBe(false);
  const other = await deriveBridgeKey("test-client", "other-secret");
  expect(await openEnvelope(other, sealed.body, sealed.signature, 1_000)).toEqual({ ok: false, reason: "bad_signature" });
  expect(await openEnvelope(key, `${sealed.body} `, sealed.signature, 1_000)).toEqual({ ok: false, reason: "bad_signature" });
  expect(await openEnvelope(key, "{", await signBroken(key), 1_000)).toEqual({ ok: false, reason: "malformed" });
  expect(await openEnvelope(key, sealed.body, sealed.signature, 1_000 + QBO_BRIDGE_MAX_SKEW_MS + 1)).toEqual({
    ok: false,
    reason: "stale",
  });
});

test("parseReply keeps each op's shape and assertNoCredentialKeys rejects seals", () => {
  expect(parseReply("check", { outcome: "environment_changed" })).toEqual({ outcome: "environment_changed" });
  expect(parseReply("complete", { outcome: "environment_changed" })).toBeNull();
  expect(parseReply("status", { status: { kind: "not_connected" } })).toEqual({ status: { kind: "not_connected" } });
  expect(() => assertNoCredentialKeys({ status: { sealed: "v1.x.y" } })).toThrow(/credential field/);
  expect(() => assertNoCredentialKeys({ company: { name: "Clinic" } })).not.toThrow();
});

test("resolveIntuitCredentials reads only the selected environment's exact key names", () => {
  const both = {
    INTUIT_DEV_CLIENT_ID: " dev-id ",
    INTUIT_DEV_CLIENT_SECRET: "dev-secret",
    INTUIT_PROD_CLIENT_ID: "prod-id",
    INTUIT_PROD_CLIENT_SECRET: "prod-secret",
  };
  expect(resolveIntuitCredentials(both)).toEqual({
    ok: true,
    environment: "sandbox",
    environmentIsDefault: true,
    clientId: "dev-id",
    clientSecret: "dev-secret",
    legacyPresent: false,
  });
  expect(resolveIntuitCredentials({ ...both, INTUIT_ENVIRONMENT: "production" })).toMatchObject({
    ok: true,
    environment: "production",
    environmentIsDefault: false,
    clientId: "prod-id",
    clientSecret: "prod-secret",
  });
  expect(resolveIntuitCredentials({ ...both, INTUIT_ENVIRONMENT: " sandbox " })).toMatchObject({
    ok: true,
    environment: "sandbox",
    environmentIsDefault: false,
  });
  for (const value of ["Production", "prod", "live"]) {
    const invalid = resolveIntuitCredentials({ ...both, INTUIT_ENVIRONMENT: value });
    expect(invalid).toEqual({
      ok: false,
      problem: { kind: "environment_invalid" },
      environment: null,
      environmentIsDefault: false,
      legacyPresent: false,
    });
  }
  const prodOnly = resolveIntuitCredentials({
    INTUIT_PROD_CLIENT_ID: "prod-id",
    INTUIT_PROD_CLIENT_SECRET: "prod-secret",
  });
  expect(prodOnly).toMatchObject({
    ok: false,
    environment: "sandbox",
    problem: { kind: "missing", environment: "sandbox", names: ["INTUIT_DEV_CLIENT_ID", "INTUIT_DEV_CLIENT_SECRET"] },
  });
  const legacyOnly = resolveIntuitCredentials({
    INTUIT_ENVIRONMENT: "production",
    INTUIT_CLIENT_ID: "old-id",
    INTUIT_CLIENT_SECRET: "old-secret",
    INTUIT_DEV_CLIENT_ID: "dev-id",
    INTUIT_DEV_CLIENT_SECRET: "dev-secret",
    INTUIT_PROD_CLIENT_ID: "prod-id",
    INTUIT_PROD_CLIENT_SECRET: "   ",
  });
  expect(legacyOnly).toEqual({
    ok: false,
    problem: { kind: "missing", environment: "production", names: ["INTUIT_PROD_CLIENT_SECRET"] },
    environment: "production",
    environmentIsDefault: false,
    legacyPresent: true,
  });
  expect(JSON.stringify(legacyOnly)).not.toMatch(/secret"|old-|dev-|prod-id/);
});

test("parseReply checks every reply against its schema and rejects extra or missing fields", () => {
  expect(parseReply("begin", { authorizeUrl: "https://appcenter.intuit.com/connect/oauth2" })).not.toBeNull();
  expect(parseReply("begin", { authorizeUrl: "x", extra: true })).toBeNull();
  const connected = {
    kind: "connected",
    environment: "production",
    realmId: "123",
    company: { name: "Clinic", legalName: null, country: "US" },
    connectedAt: 1,
    authorizationExpiresAt: 2,
    lastCheck: { kind: "ok", at: 3 },
  };
  expect(parseReply("status", { status: connected })).toEqual({ status: connected });
  expect(parseReply("status", { status: { ...connected, realmId: 123 } })).toBeNull();
  expect(parseReply("status", { status: { ...connected, environment: "staging" } })).toBeNull();
  const stopped = { kind: "stopped", stop: { kind: "not_connected" } };
  expect(parseReply("inventory_start", { start: stopped })).toEqual({ start: stopped });
  expect(parseReply("inventory_page", { page: stopped })).toEqual({ page: stopped });
  expect(parseReply("inventory_page", { page: { ...stopped, rows: [] } })).toBeNull();
  const item = { id: "1", name: "A", fullName: "A", sku: "A", type: "Inventory", active: true, trackQtyOnHand: true, qtyOnHand: -1.5 };
  const more = { kind: "qbo", page: 3, items: [item], next: "a.b" };
  expect(parseReply("inventory_page", { page: more })).toEqual({ page: more });
  expect(parseReply("inventory_page", { page: { ...more, next: null } })).toBeNull();
  expect(parseReply("inventory_page", { page: { ...more, kind: "qbo_last" } })).toBeNull();
  expect(parseReply("inventory_page", { page: { kind: "qbo_last", page: 3, items: [item], countAtEnd: 3001 } })).not.toBeNull();
  expect(parseReply("inventory_page", { page: { kind: "qbo", page: 3, items: [{ ...item, qtyOnHand: "1" }], next: "a.b" } })).toBeNull();
  const level = { kind: "levels", page: 0, rows: [{ skuId: "s1", location: "qbo", onHand: 2 }], next: null };
  expect(parseReply("inventory_page", { page: level })).toEqual({ page: level });
  expect(parseReply("inventory_page", { page: { ...level, rows: [{ skuId: "s1", location: "bin", onHand: 2 }] } })).toBeNull();
});

test("a read cursor opens only with its key, unchanged, and never as an envelope", async () => {
  const key = await deriveBridgeKey("test-client", "test-secret");
  const read = { userId: "user", orgId: "org", environment: "production" as const, realmId: "123", startedAt: 1, expiresAt: 2 };
  const cursor: ReadCursor = { read, source: "qbo", page: 4, start: 4001, saveId: "save-1" };
  const token = await sealCursor(key, cursor);
  expect(await openCursor(key, token)).toEqual(cursor);
  expect(await openCursor(await deriveBridgeKey("test-client", "other-secret"), token)).toBeNull();
  const [payload = "", signature = ""] = token.split(".");
  const forged = bytesToBase64Url(new TextEncoder().encode(JSON.stringify({ ...cursor, start: 1 })));
  expect(await openCursor(key, `${forged}.${signature}`)).toBeNull();
  expect(await openCursor(key, `${payload}.${signature.slice(0, -1)}A`)).toBeNull();
  expect(await openCursor(key, `${payload}.`)).toBeNull();
  expect(await openCursor(key, "x".repeat(READ_CURSOR_MAX_LENGTH) + `.${signature}`)).toBeNull();
  for (const bad of [{ ...cursor, page: -1 }, { ...cursor, page: 1.5 }, { ...cursor, start: 0 }, { ...cursor, extra: true }]) {
    expect(await openCursor(key, await sealCursor(key, bad as ReadCursor))).toBeNull();
  }
  const envelope = await sealEnvelope(key, { v: 1, issuedAt: 1, actor, request: { op: "status" } });
  expect(await openCursor(key, `${bytesToBase64Url(new TextEncoder().encode(envelope.body))}.${envelope.signature.slice(3)}`)).toBeNull();
  expect((await openEnvelope(key, payload, `v1=${signature}`, 1)).ok).toBe(false);
});

async function signBroken(key: CryptoKey): Promise<string> {
  const signature = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode("{"));
  let binary = "";
  for (const byte of new Uint8Array(signature)) binary += String.fromCharCode(byte);
  return `v1=${btoa(binary).replaceAll("+", "-").replaceAll("/", "_").replaceAll("=", "")}`;
}
