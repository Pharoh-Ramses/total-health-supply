import { v, type Infer } from "convex/values";

import {
  checkObservationV,
  companySummaryV,
  isRealmId,
  qboEnvironmentV,
  reconnectReasonV,
  type BridgeActor,
  type CheckObservation,
  type CompanySummary,
  type ConnectionStatus,
  type QboEnvironment,
  type ReconnectReason,
} from "./protocol";

export const STATE_TTL_MS = 10 * 60_000;
export const MAX_OPEN_AUTHORIZATIONS = 5;
export const LEASE_MS = 30_000;
export const LEASE_MARGIN_MS = 10_000;
export const ACCESS_SKEW_MS = 5 * 60_000;

export const sealedTokensV = {
  sealed: v.string(),
  accessExpiresAt: v.number(),
  refreshExpiresAt: v.number(),
};
const sealedTokensDoc = v.object(sealedTokensV);
export type SealedTokenFields = Infer<typeof sealedTokensDoc>;

export const credentialV = v.union(
  v.object({ kind: v.literal("usable"), ...sealedTokensV }),
  v.object({
    kind: v.literal("rejected"),
    ...sealedTokensV,
    at: v.number(),
    by: v.union(v.literal("token_endpoint"), v.literal("api")),
  }),
  v.object({
    kind: v.literal("lost"),
    at: v.number(),
    reason: v.union(v.literal("refresh_expired"), v.literal("unreadable")),
  }),
);
export type Credential = Infer<typeof credentialV>;

export const leaseV = v.union(v.null(), v.object({ id: v.string(), expiresAt: v.number() }));

export const qboAuthorizationFields = {
  stateHash: v.string(),
  orgId: v.string(),
  userId: v.string(),
  environment: qboEnvironmentV,
  redirectUri: v.string(),
  expiresAt: v.number(),
};
const authorizationDoc = v.object(qboAuthorizationFields);
export type PendingAuthorization = Infer<typeof authorizationDoc>;

export const qboConnectionFields = {
  orgId: v.string(),
  environment: qboEnvironmentV,
  realmId: v.string(),
  connectedBy: v.string(),
  connectedAt: v.number(),
  generation: v.number(),
  credential: credentialV,
  lease: leaseV,
  company: v.union(v.null(), companySummaryV),
  lastCheck: checkObservationV,
};
const connectionDoc = v.object(qboConnectionFields);
export type ConnectionFields = Infer<typeof connectionDoc>;

export const stateVerdictV = v.union(
  v.object({ kind: v.literal("accepted"), environment: qboEnvironmentV, redirectUri: v.string() }),
  v.object({
    kind: v.literal("rejected"),
    reason: v.union(
      v.literal("unknown"),
      v.literal("expired"),
      v.literal("wrong_org"),
      v.literal("wrong_user"),
    ),
  }),
);
export type StateVerdict = Infer<typeof stateVerdictV>;

export const accessDecisionV = v.union(
  v.object({ kind: v.literal("environment_changed") }),
  v.object({ kind: v.literal("not_connected") }),
  v.object({ kind: v.literal("reconnect_required"), reason: reconnectReasonV }),
  v.object({ kind: v.literal("wait"), until: v.number() }),
  v.object({
    kind: v.literal("use"),
    generation: v.number(),
    environment: qboEnvironmentV,
    realmId: v.string(),
    sealed: v.string(),
  }),
  v.object({
    kind: v.literal("refresh"),
    generation: v.number(),
    environment: qboEnvironmentV,
    realmId: v.string(),
    sealed: v.string(),
    leaseId: v.string(),
    deadline: v.number(),
  }),
);
export type AccessDecision = Infer<typeof accessDecisionV>;
export type AccessRequest = { environment: QboEnvironment; leaseId: string; after401Generation: number | null; retryRejected: boolean };

export const evidenceV = v.union(
  v.object({ kind: v.literal("rotated"), tokens: v.object(sealedTokensV) }),
  v.object({ kind: v.literal("refresh_rejected") }),
  v.object({ kind: v.literal("access_rejected") }),
  v.object({ kind: v.literal("unreadable") }),
  v.object({ kind: v.literal("refresh_unavailable") }),
);
export type Evidence = Infer<typeof evidenceV>;
export type Attempt = { generation: number; leaseId: string | null };

export const connectionSnapshotV = v.object({
  orgId: v.string(),
  environment: qboEnvironmentV,
  realmId: v.string(),
  connectedBy: v.string(),
  connectedAt: v.number(),
  generation: v.number(),
  credential: v.union(
    v.object({ kind: v.literal("usable"), refreshExpiresAt: v.number() }),
    v.object({
      kind: v.literal("rejected"),
      at: v.number(),
      by: v.union(v.literal("token_endpoint"), v.literal("api")),
      refreshExpiresAt: v.number(),
    }),
    v.object({
      kind: v.literal("lost"),
      at: v.number(),
      reason: v.union(v.literal("refresh_expired"), v.literal("unreadable")),
    }),
  ),
  company: v.union(v.null(), companySummaryV),
  lastCheck: checkObservationV,
});
export type ConnectionSnapshot = Infer<typeof connectionSnapshotV>;

export function judgeState(row: PendingAuthorization | null, actor: BridgeActor, now: number): StateVerdict {
  if (row === null) return { kind: "rejected", reason: "unknown" };
  if (now >= row.expiresAt) return { kind: "rejected", reason: "expired" };
  if (row.orgId !== actor.orgId) return { kind: "rejected", reason: "wrong_org" };
  if (row.userId !== actor.userId) return { kind: "rejected", reason: "wrong_user" };
  return { kind: "accepted", environment: row.environment, redirectUri: row.redirectUri };
}

export function grantConnection(
  existing: ConnectionFields | null,
  grant: {
    orgId: string;
    userId: string;
    environment: QboEnvironment;
    realmId: string;
    tokens: SealedTokenFields;
  },
  now: number,
): ConnectionFields {
  return {
    orgId: grant.orgId,
    environment: grant.environment,
    realmId: grant.realmId,
    connectedBy: grant.userId,
    connectedAt: now,
    generation: (existing?.generation ?? 0) + 1,
    credential: { kind: "usable", ...grant.tokens },
    lease: null,
    company: existing !== null && existing.realmId === grant.realmId && existing.environment === grant.environment ? existing.company : null,
    lastCheck: { kind: "never" },
  };
}

export function decideAccess(
  row: ConnectionFields | null,
  now: number,
  req: AccessRequest,
): { decision: AccessDecision; patch: Partial<ConnectionFields> | null } {
  if (row === null) return { decision: { kind: "not_connected" }, patch: null };
  if (row.environment !== req.environment) {
    return { decision: { kind: "environment_changed" }, patch: null };
  }
  const credential = row.credential;
  if (credential.kind === "lost") {
    return { decision: { kind: "reconnect_required", reason: credential.reason }, patch: null };
  }
  if (now >= credential.refreshExpiresAt) {
    return {
      decision: { kind: "reconnect_required", reason: "refresh_expired" },
      patch: { credential: { kind: "lost", at: now, reason: "refresh_expired" }, lease: null },
    };
  }
  if (credential.kind === "rejected" && !req.retryRejected) {
    return {
      decision: {
        kind: "reconnect_required",
        reason: credential.by === "api" ? "access_rejected" : "refresh_rejected",
      },
      patch: null,
    };
  }
  if (
    credential.kind === "usable" &&
    credential.accessExpiresAt - now > ACCESS_SKEW_MS &&
    (req.after401Generation === null || row.generation > req.after401Generation)
  ) {
    return {
      decision: {
        kind: "use",
        generation: row.generation,
        environment: row.environment,
        realmId: row.realmId,
        sealed: credential.sealed,
      },
      patch: null,
    };
  }
  if (row.lease !== null && row.lease.expiresAt > now) {
    return { decision: { kind: "wait", until: row.lease.expiresAt }, patch: null };
  }
  const lease = { id: req.leaseId, expiresAt: now + LEASE_MS };
  return {
    decision: {
      kind: "refresh",
      generation: row.generation,
      environment: row.environment,
      realmId: row.realmId,
      sealed: credential.sealed,
      leaseId: lease.id,
      deadline: lease.expiresAt - LEASE_MARGIN_MS,
    },
    patch: { lease },
  };
}

export function settle(
  row: ConnectionFields | null,
  attempt: Attempt,
  evidence: Evidence,
  now: number,
): { verdict: "applied" | "stale"; patch: Partial<ConnectionFields> | null } {
  if (row === null) return { verdict: "stale", patch: null };
  const ownsLease = attempt.leaseId !== null && row.lease?.id === attempt.leaseId;
  const lease = ownsLease ? null : row.lease;
  const current = row.generation === attempt.generation;
  if (evidence.kind === "rotated") {
    if (!current) return { verdict: "stale", patch: { lease } };
    return {
      verdict: "applied",
      patch: { credential: { kind: "usable", ...evidence.tokens }, generation: row.generation + 1, lease },
    };
  }
  if (evidence.kind === "refresh_rejected") {
    if (!current || !ownsLease || row.credential.kind === "lost") return { verdict: "stale", patch: { lease } };
    return {
      verdict: "applied",
      patch: {
        credential: {
          kind: "rejected",
          sealed: row.credential.sealed,
          accessExpiresAt: row.credential.accessExpiresAt,
          refreshExpiresAt: row.credential.refreshExpiresAt,
          at: now,
          by: "token_endpoint",
        },
        lease,
      },
    };
  }
  if (evidence.kind === "access_rejected") {
    if (!current || row.credential.kind !== "usable") return { verdict: "stale", patch: { lease } };
    return {
      verdict: "applied",
      patch: {
        credential: {
          kind: "rejected",
          sealed: row.credential.sealed,
          accessExpiresAt: row.credential.accessExpiresAt,
          refreshExpiresAt: row.credential.refreshExpiresAt,
          at: now,
          by: "api",
        },
        lease,
      },
    };
  }
  if (evidence.kind === "unreadable") {
    if (!current) return { verdict: "stale", patch: { lease } };
    return {
      verdict: "applied",
      patch: { credential: { kind: "lost", at: now, reason: "unreadable" }, lease },
    };
  }
  if (evidence.kind === "refresh_unavailable") {
    return { verdict: "applied", patch: { lease } };
  }
  const unreachable: never = evidence;
  void unreachable;
  throw new Error("unhandled QuickBooks evidence");
}

export function observe(
  row: ConnectionFields,
  observation: CheckObservation,
  company: CompanySummary | null,
): Partial<ConnectionFields> | null {
  if (observation.kind === "never") return null;
  if (row.lastCheck.kind !== "never" && observation.at < row.lastCheck.at) return null;
  if (observation.kind === "ok" && company !== null) {
    return { lastCheck: observation, company };
  }
  return { lastCheck: observation };
}

export function snapshotOf(row: ConnectionFields): ConnectionSnapshot {
  const credential = row.credential;
  return {
    orgId: row.orgId,
    environment: row.environment,
    realmId: row.realmId,
    connectedBy: row.connectedBy,
    connectedAt: row.connectedAt,
    generation: row.generation,
    company: row.company,
    lastCheck: row.lastCheck,
    credential:
      credential.kind === "lost"
        ? { kind: "lost", at: credential.at, reason: credential.reason }
        : credential.kind === "rejected"
          ? {
              kind: "rejected",
              at: credential.at,
              by: credential.by,
              refreshExpiresAt: credential.refreshExpiresAt,
            }
          : { kind: "usable", refreshExpiresAt: credential.refreshExpiresAt },
  };
}

export function statusOf(snapshot: ConnectionSnapshot | null, now: number): ConnectionStatus {
  if (snapshot === null) return { kind: "not_connected" };
  if (!isRealmId(snapshot.realmId)) return { kind: "not_connected" };
  const shared = {
    environment: snapshot.environment,
    realmId: snapshot.realmId,
    company: snapshot.company,
    lastCheck: snapshot.lastCheck,
  };
  const credential = snapshot.credential;
  if (credential.kind === "lost") {
    return {
      kind: "reconnect_required",
      ...shared,
      reason: credential.reason,
      since: credential.at,
      canRetry: false,
    };
  }
  if (credential.kind === "rejected") {
    return {
      kind: "reconnect_required",
      ...shared,
      reason: credential.by === "api" ? "access_rejected" : "refresh_rejected",
      since: credential.at,
      canRetry: true,
    };
  }
  if (now >= credential.refreshExpiresAt) {
    return {
      kind: "reconnect_required",
      ...shared,
      reason: "refresh_expired",
      since: credential.refreshExpiresAt,
      canRetry: false,
    };
  }
  return {
    kind: "connected",
    ...shared,
    connectedAt: snapshot.connectedAt,
    authorizationExpiresAt: credential.refreshExpiresAt,
  };
}
