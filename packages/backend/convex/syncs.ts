import { v } from "convex/values";

import { internal } from "./_generated/api";
import type { Doc } from "./_generated/dataModel";
import { internalMutation, internalQuery, type MutationCtx } from "./_generated/server";
import { staffQuery } from "./lib/access";
import { actorV } from "./lib/command";
import {
  advance,
  CHANGES_OVERLAP_MS,
  decideStart,
  finish as finishRun,
  isStale,
  syncModeV,
  syncSourceV,
  syncTallyV,
  type SyncMode,
  type SyncSource,
} from "./lib/syncState";

async function rowFor(ctx: MutationCtx, source: SyncSource): Promise<Doc<"integrationSyncs"> | null> {
  return await ctx.db
    .query("integrationSyncs")
    .withIndex("by_source", (q) => q.eq("source", source))
    .unique();
}

/** Starts a run unless one is live. The first step is scheduled in the same transaction. */
async function start(ctx: MutationCtx, source: SyncSource, mode: SyncMode) {
  const row = await rowFor(ctx, source);
  const now = Date.now();
  const decision = decideStart(row, mode, now, crypto.randomUUID());
  if (decision.kind === "running") return { kind: "running" as const, mode: decision.run.mode };
  if (row && decision.abandoned) {
    const { last } = finishRun(decision.abandoned, "failed", now, "Stopped without finishing. A new run replaced it.");
    await ctx.db.patch(row._id, { run: decision.run, last });
  } else if (row) await ctx.db.patch(row._id, { run: decision.run });
  else await ctx.db.insert("integrationSyncs", { source, run: decision.run });
  const run = decision.run;
  const wooStep = {
    runId: run.id,
    status: "any" as const,
    page: 1,
    modifiedAfter: run.mode === "changes" && row?.okSince !== undefined ? row.okSince - CHANGES_OVERLAP_MS : null,
  };
  switch (source) {
    case "woo":
      await ctx.scheduler.runAfter(0, internal.wooSync.step, wooStep);
      break;
    case "wooOrders":
      await ctx.scheduler.runAfter(0, internal.wooOrders.step, wooStep);
      break;
    case "qbo":
      await ctx.scheduler.runAfter(0, internal.qboSync.step, { runId: run.id, cursor: null });
      break;
  }
  return { kind: "started" as const, mode: run.mode };
}

export const status = staffQuery({
  args: {},
  handler: async (ctx) => {
    const rows = await ctx.db.query("integrationSyncs").take(4);
    const now = Date.now();
    const pick = (source: SyncSource) => {
      const row = rows.find((candidate) => candidate.source === source);
      const run = row?.run ?? null;
      return { run, stale: run !== null && isStale(run, now), last: row?.last ?? null, lastEventAt: row?.lastEventAt ?? null };
    };
    return { woo: pick("woo"), wooOrders: pick("wooOrders"), qbo: pick("qbo") };
  },
});

export const requestWoo = internalMutation({
  args: { actor: actorV, mode: syncModeV },
  handler: async (ctx, args) => await start(ctx, "woo", args.mode),
});

export const requestWooOrders = internalMutation({
  args: { actor: actorV, mode: syncModeV },
  handler: async (ctx, args) => await start(ctx, "wooOrders", args.mode),
});

export const requestQbo = internalMutation({
  args: { actor: actorV },
  handler: async (ctx) => await start(ctx, "qbo", "full"),
});

/**
 * Cron entry. Only the deployment with SCHEDULED_SYNC=on syncs on a schedule,
 * so a dev deployment that shares the QuickBooks connection never rotates its tokens.
 */
export const scheduled = internalMutation({
  args: { source: syncSourceV, mode: syncModeV },
  handler: async (ctx, args) => {
    if (process.env.SCHEDULED_SYNC?.trim() !== "on") return null;
    await start(ctx, args.source, args.mode);
    return null;
  },
});

export const current = internalQuery({
  args: { source: syncSourceV, runId: v.string() },
  handler: async (ctx, args) => {
    const row = await ctx.db
      .query("integrationSyncs")
      .withIndex("by_source", (q) => q.eq("source", args.source))
      .unique();
    return row?.run?.id === args.runId ? row.run : null;
  },
});

/** Records one finished page. False means a newer run replaced this one and the caller stops. */
export async function recordPage(
  ctx: MutationCtx,
  source: SyncSource,
  runId: string,
  tally: { processed: number; created: number; updated: number },
): Promise<boolean> {
  const row = await rowFor(ctx, source);
  if (!row?.run || row.run.id !== runId) return false;
  await ctx.db.patch(row._id, { run: advance(row.run, tally, Date.now()) });
  return true;
}

export const progress = internalMutation({
  args: { source: syncSourceV, runId: v.string(), tally: syncTallyV },
  handler: async (ctx, args) => await recordPage(ctx, args.source, args.runId, args.tally),
});

export const finish = internalMutation({
  args: {
    source: syncSourceV,
    runId: v.string(),
    outcome: v.union(v.literal("ok"), v.literal("failed")),
    message: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const row = await rowFor(ctx, args.source);
    if (!row?.run || row.run.id !== args.runId) return null;
    if (args.outcome === "failed") console.error(`[sync] ${args.source} failed: ${args.message ?? "no detail"}`);
    await ctx.db.patch(row._id, finishRun(row.run, args.outcome, Date.now(), args.message));
    return null;
  },
});
