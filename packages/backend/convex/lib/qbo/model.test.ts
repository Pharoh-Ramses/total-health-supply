import { expect, test } from "vitest";

import {
  ACCESS_SKEW_MS,
  LEASE_MS,
  decideAccess,
  grantConnection,
  judgeState,
  settle,
  statusOf,
  snapshotOf,
  type ConnectionFields,
  type SealedTokenFields,
} from "./model";

const NOW = 1_700_000_000_000;
const tokens: SealedTokenFields = {
  sealed: "v1.iv.cipher",
  accessExpiresAt: NOW + 60 * 60_000,
  refreshExpiresAt: NOW + 100 * 24 * 60 * 60_000,
};

function row(patch: Partial<ConnectionFields> = {}): ConnectionFields {
  return {
    orgId: "org",
    environment: "sandbox",
    realmId: "123",
    connectedBy: "user",
    connectedAt: NOW,
    generation: 1,
    credential: { kind: "usable", ...tokens },
    lease: null,
    company: { name: "Clinic", legalName: null, country: "US" },
    lastCheck: { kind: "never" },
    ...patch,
  };
}

test("judgeState accepts only the same user and org before expiry", () => {
  const pending = {
    stateHash: "hash",
    orgId: "org",
    userId: "user",
    environment: "sandbox" as const,
    redirectUri: "http://localhost:3001/api/quickbooks/callback",
    expiresAt: NOW + 1_000,
  };
  expect(judgeState(null, { userId: "user", orgId: "org" }, NOW)).toEqual({
    kind: "rejected",
    reason: "unknown",
  });
  expect(judgeState(pending, { userId: "user", orgId: "org" }, pending.expiresAt)).toEqual({
    kind: "rejected",
    reason: "expired",
  });
  expect(judgeState(pending, { userId: "user", orgId: "other" }, NOW).kind).toBe("rejected");
  expect(judgeState(pending, { userId: "other", orgId: "org" }, NOW)).toMatchObject({ reason: "wrong_user" });
  expect(judgeState(pending, { userId: "user", orgId: "org" }, NOW)).toMatchObject({ kind: "accepted" });
});

test("grantConnection continues generation and keeps the company only for the same realm", () => {
  const existing = row({ generation: 4 });
  const same = grantConnection(existing, { orgId: "org", userId: "next", environment: "sandbox", realmId: "123", tokens }, NOW);
  expect(same.generation).toBe(5);
  expect(same.company?.name).toBe("Clinic");
  expect(same.credential.kind).toBe("usable");
  const other = grantConnection(existing, { orgId: "org", userId: "next", environment: "sandbox", realmId: "999", tokens }, NOW);
  expect(other.company).toBeNull();
  expect(other.generation).toBe(5);
  expect(grantConnection(null, { orgId: "org", userId: "next", environment: "sandbox", realmId: "123", tokens }, NOW).generation).toBe(1);
});

test("decideAccess orders use, wait, and refresh", () => {
  expect(decideAccess(null, NOW, { environment: "sandbox", leaseId: "l", after401Generation: null, retryRejected: false }).decision.kind).toBe(
    "not_connected",
  );
  const lost = row({ credential: { kind: "lost", at: NOW, reason: "unreadable" } });
  expect(decideAccess(lost, NOW, { environment: "sandbox", leaseId: "l", after401Generation: null, retryRejected: true }).decision).toEqual({
    kind: "reconnect_required",
    reason: "unreadable",
  });
  const expired = row({
    credential: { kind: "usable", ...tokens, refreshExpiresAt: NOW },
  });
  const expiredDecision = decideAccess(expired, NOW, { environment: "sandbox", leaseId: "l", after401Generation: null, retryRejected: false });
  expect(expiredDecision.decision).toEqual({ kind: "reconnect_required", reason: "refresh_expired" });
  expect(expiredDecision.patch?.credential).toMatchObject({ kind: "lost", reason: "refresh_expired" });
  const rejected = row({
    credential: { kind: "rejected", ...tokens, at: NOW, by: "token_endpoint" },
  });
  expect(
    decideAccess(rejected, NOW, { environment: "sandbox", leaseId: "l", after401Generation: null, retryRejected: false }).decision,
  ).toMatchObject({ reason: "refresh_rejected" });
  expect(decideAccess(row(), NOW, { environment: "sandbox", leaseId: "l", after401Generation: null, retryRejected: false }).decision.kind).toBe(
    "use",
  );
  const forced = decideAccess(row(), NOW, { environment: "sandbox", leaseId: "l", after401Generation: 1, retryRejected: false });
  expect(forced.decision.kind).toBe("refresh");
  const leasedFresh = row({ lease: { id: "held", expiresAt: NOW + 5_000 } });
  expect(
    decideAccess(leasedFresh, NOW, { environment: "sandbox", leaseId: "l", after401Generation: null, retryRejected: false }).decision.kind,
  ).toBe("use");
  const waiting = row({
    lease: { id: "held", expiresAt: NOW + 5_000 },
    credential: { kind: "usable", ...tokens, accessExpiresAt: NOW + ACCESS_SKEW_MS },
  });
  expect(decideAccess(waiting, NOW, { environment: "sandbox", leaseId: "l", after401Generation: null, retryRejected: false }).decision).toEqual({
    kind: "wait",
    until: NOW + 5_000,
  });
  const nearExpiry = row({
    credential: { kind: "usable", ...tokens, accessExpiresAt: NOW + ACCESS_SKEW_MS },
  });
  const refresh = decideAccess(nearExpiry, NOW, { environment: "sandbox", leaseId: "lease-1", after401Generation: null, retryRejected: false });
  expect(refresh.decision.kind).toBe("refresh");
  if (refresh.decision.kind === "refresh") {
    expect(refresh.decision.deadline).toBe(NOW + LEASE_MS - 10_000);
  }
});

test("settle follows the evidence table", () => {
  const base = row({ lease: { id: "lease-a", expiresAt: NOW + LEASE_MS } });
  const rotated = settle(
    base,
    { generation: 1, leaseId: null },
    { kind: "rotated", tokens: { ...tokens, sealed: "v1.new" } },
    NOW,
  );
  expect(rotated.verdict).toBe("applied");
  expect(rotated.patch).toMatchObject({ generation: 2, credential: { kind: "usable", sealed: "v1.new" } });

  const rejected = settle(base, { generation: 1, leaseId: "lease-a" }, { kind: "refresh_rejected" }, NOW);
  expect(rejected.verdict).toBe("applied");
  expect(rejected.patch?.credential).toMatchObject({ kind: "rejected", by: "token_endpoint", sealed: tokens.sealed });

  const loser = settle(base, { generation: 1, leaseId: "lease-b" }, { kind: "refresh_rejected" }, NOW);
  expect(loser.verdict).toBe("stale");
  expect(loser.patch?.credential).toBeUndefined();

  const staleLineage = settle(
    row({ generation: 2 }),
    { generation: 1, leaseId: "lease-a" },
    { kind: "rotated", tokens },
    NOW,
  );
  expect(staleLineage.verdict).toBe("stale");

  const access = settle(base, { generation: 1, leaseId: null }, { kind: "access_rejected" }, NOW);
  expect(access.patch?.credential).toMatchObject({ kind: "rejected", by: "api", sealed: tokens.sealed });

  const unreadable = settle(base, { generation: 1, leaseId: "lease-a" }, { kind: "unreadable" }, NOW);
  expect(unreadable.patch?.credential).toEqual({ kind: "lost", at: NOW, reason: "unreadable" });

  const unavailable = settle(base, { generation: 1, leaseId: "lease-a" }, { kind: "refresh_unavailable" }, NOW);
  expect(unavailable).toEqual({ verdict: "applied", patch: { lease: null } });

  const lostRace = settle(
    row({ credential: { kind: "lost", at: NOW, reason: "refresh_expired" }, lease: { id: "lease-a", expiresAt: NOW + 1 } }),
    { generation: 1, leaseId: "lease-a" },
    { kind: "refresh_rejected" },
    NOW,
  );
  expect(lostRace.verdict).toBe("stale");
});

test("snapshotOf drops the seal and statusOf derives the phase", () => {
  const current = row();
  expect(snapshotOf(current)).not.toHaveProperty("credential.sealed");
  expect(statusOf(snapshotOf(current), NOW)).toMatchObject({
    kind: "connected",
    realmId: "123",
    authorizationExpiresAt: tokens.refreshExpiresAt,
  });
  const rejected = row({ credential: { kind: "rejected", ...tokens, at: NOW, by: "api" } });
  expect(statusOf(snapshotOf(rejected), NOW)).toMatchObject({
    kind: "reconnect_required",
    reason: "access_rejected",
    canRetry: true,
  });
  expect(statusOf(null, NOW)).toEqual({ kind: "not_connected" });
});
