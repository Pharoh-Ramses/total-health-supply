import { v } from "convex/values";

import { internalMutation, internalQuery } from "./_generated/server";
import type { MutationCtx } from "./_generated/server";
import type { Id } from "./_generated/dataModel";
import {
  MAX_OPEN_AUTHORIZATIONS,
  STATE_TTL_MS,
  accessDecisionV,
  connectionSnapshotV,
  decideAccess,
  evidenceV,
  grantConnection,
  judgeState,
  observe,
  sealedTokensV,
  settle,
  snapshotOf,
  stateVerdictV,
  type ConnectionFields,
} from "./lib/qbo/model";
import { QBO_BRIDGE_MAX_SKEW_MS, checkObservationV, companySummaryV, qboEnvironmentV } from "./lib/qbo/protocol";

async function connectionByOrg(ctx: MutationCtx, orgId: string) {
  return ctx.db
    .query("qboConnections")
    .withIndex("by_org", (q) => q.eq("orgId", orgId))
    .unique();
}

async function applyPatch(
  ctx: MutationCtx,
  id: Id<"qboConnections">,
  patch: Partial<ConnectionFields> | null,
) {
  if (patch === null) return;
  await ctx.db.patch(id, patch);
}

export const openAuthorization = internalMutation({
  args: {
    stateHash: v.string(),
    requestHash: v.string(),
    issuedAt: v.number(),
    orgId: v.string(),
    userId: v.string(),
    environment: qboEnvironmentV,
    redirectUri: v.string(),
  },
  returns: v.boolean(),
  handler: async (ctx, args) => {
    const now = Date.now();
    if (Math.abs(now - args.issuedAt) > QBO_BRIDGE_MAX_SKEW_MS) return false;
    const replay = await ctx.db.query("qboBridgeRequests")
      .withIndex("by_hash", (q) => q.eq("requestHash", args.requestHash)).unique();
    if (replay) return false;
    const expired = await ctx.db.query("qboBridgeRequests")
      .withIndex("by_expiry", (q) => q.lt("expiresAt", now)).take(100);
    for (const entry of expired) await ctx.db.delete(entry._id);
    await ctx.db.insert("qboBridgeRequests", {
      requestHash: args.requestHash,
      expiresAt: args.issuedAt + QBO_BRIDGE_MAX_SKEW_MS,
    });
    const rows = await ctx.db
      .query("qboAuthorizations")
      .withIndex("by_org", (q) => q.eq("orgId", args.orgId))
      .collect();
    const open = [];
    for (const row of rows) {
      if (row.expiresAt <= now) {
        await ctx.db.delete(row._id);
      } else {
        open.push(row);
      }
    }
    open.sort((left, right) => left.expiresAt - right.expiresAt);
    while (open.length >= MAX_OPEN_AUTHORIZATIONS) {
      const oldest = open.shift();
      if (oldest) await ctx.db.delete(oldest._id);
    }
    await ctx.db.insert("qboAuthorizations", {
      stateHash: args.stateHash,
      orgId: args.orgId,
      userId: args.userId,
      environment: args.environment,
      redirectUri: args.redirectUri,
      expiresAt: now + STATE_TTL_MS,
    });
    return true;
  },
});

export const consumeAuthorization = internalMutation({
  args: { stateHash: v.string(), orgId: v.string(), userId: v.string() },
  returns: stateVerdictV,
  handler: async (ctx, args) => {
    const row = await ctx.db
      .query("qboAuthorizations")
      .withIndex("by_state_hash", (q) => q.eq("stateHash", args.stateHash))
      .unique();
    if (row) await ctx.db.delete(row._id);
    return judgeState(row, { userId: args.userId, orgId: args.orgId }, Date.now());
  },
});

export const storeGrant = internalMutation({
  args: {
    orgId: v.string(),
    userId: v.string(),
    environment: qboEnvironmentV,
    realmId: v.string(),
    tokens: v.object(sealedTokensV),
  },
  returns: v.null(),
  handler: async (ctx, args) => {
    const existing = await connectionByOrg(ctx, args.orgId);
    const next = grantConnection(
      existing,
      {
        orgId: args.orgId,
        userId: args.userId,
        environment: args.environment,
        realmId: args.realmId,
        tokens: args.tokens,
      },
      Date.now(),
    );
    if (existing) await ctx.db.replace(existing._id, next);
    else await ctx.db.insert("qboConnections", next);
    return null;
  },
});

export const acquireAccess = internalMutation({
  args: {
    environment: qboEnvironmentV,
    orgId: v.string(),
    leaseId: v.string(),
    after401Generation: v.union(v.number(), v.null()),
    retryRejected: v.boolean(),
  },
  returns: accessDecisionV,
  handler: async (ctx, args) => {
    const row = await connectionByOrg(ctx, args.orgId);
    const { decision, patch } = decideAccess(row, Date.now(), args);
    if (row) await applyPatch(ctx, row._id, patch);
    return decision;
  },
});

export const settleAttempt = internalMutation({
  args: {
    orgId: v.string(),
    attempt: v.object({
      generation: v.number(),
      leaseId: v.union(v.string(), v.null()),
    }),
    evidence: evidenceV,
  },
  returns: v.union(v.literal("applied"), v.literal("stale")),
  handler: async (ctx, args) => {
    const row = await connectionByOrg(ctx, args.orgId);
    const { verdict, patch } = settle(row, args.attempt, args.evidence, Date.now());
    if (row) await applyPatch(ctx, row._id, patch);
    return verdict;
  },
});

export const recordCheck = internalMutation({
  args: {
    orgId: v.string(),
    generation: v.number(),
    observation: checkObservationV,
    company: v.union(companySummaryV, v.null()),
  },
  returns: v.null(),
  handler: async (ctx, args) => {
    const row = await connectionByOrg(ctx, args.orgId);
    if (!row || row.generation !== args.generation) return null;
    await applyPatch(ctx, row._id, observe(row, args.observation, args.company));
    return null;
  },
});

export const snapshot = internalQuery({
  args: { orgId: v.string() },
  returns: v.union(connectionSnapshotV, v.null()),
  handler: async (ctx, args) => {
    const row = await ctx.db
      .query("qboConnections")
      .withIndex("by_org", (q) => q.eq("orgId", args.orgId))
      .unique();
    return row ? snapshotOf(row) : null;
  },
});

/** The one connected company a scheduled read uses. A second org's connection is a setup to resolve by hand. */
export const connectedOrg = internalQuery({
  args: {},
  handler: async (ctx) => {
    const rows = await ctx.db.query("qboConnections").take(2);
    if (rows.length !== 1) return { kind: rows.length === 0 ? ("none" as const) : ("several" as const) };
    const row = rows[0]!;
    return {
      kind: "one" as const,
      orgId: row.orgId,
      environment: row.environment,
      realmId: row.realmId,
      companyName: row.company?.name ?? null,
    };
  },
});

/**
 * Removes one org's connection without revoking it at Intuit. Revoking can end
 * the app's access to the whole company, which another org's connection to the
 * same company still uses. The forgotten refresh token expires unused.
 */
export const forget = internalMutation({
  args: { orgId: v.string(), realmId: v.string() },
  handler: async (ctx, args) => {
    const row = await ctx.db
      .query("qboConnections")
      .withIndex("by_org", (q) => q.eq("orgId", args.orgId))
      .unique();
    if (row === null) return { kind: "none" as const };
    if (row.realmId !== args.realmId) return { kind: "other_realm" as const, realmId: row.realmId };
    await ctx.db.delete(row._id);
    const pending = await ctx.db
      .query("qboAuthorizations")
      .withIndex("by_org", (q) => q.eq("orgId", args.orgId))
      .collect();
    for (const authorization of pending) await ctx.db.delete(authorization._id);
    return { kind: "forgotten" as const, authorizations: pending.length };
  },
});
