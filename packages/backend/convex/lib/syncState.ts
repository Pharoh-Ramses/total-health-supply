import { v, type Infer } from "convex/values";

/** A run whose heartbeat is older than this is treated as dead, so a new run may take its place. */
export const SYNC_STALE_MS = 15 * 60_000;

export const syncSourceV = v.union(v.literal("woo"), v.literal("wooOrders"), v.literal("qbo"));
export type SyncSource = Infer<typeof syncSourceV>;

export const syncModeV = v.union(v.literal("full"), v.literal("changes"));
export type SyncMode = Infer<typeof syncModeV>;

const tallyFields = {
  pages: v.number(),
  processed: v.number(),
  created: v.number(),
  updated: v.number(),
};
export const syncTallyV = v.object({ processed: v.number(), created: v.number(), updated: v.number() });
export type SyncTally = Infer<typeof syncTallyV>;

export const syncRunV = v.object({
  id: v.string(),
  mode: syncModeV,
  startedAt: v.number(),
  heartbeatAt: v.number(),
  ...tallyFields,
});
export type SyncRun = Infer<typeof syncRunV>;

export const syncLastV = v.object({
  id: v.string(),
  mode: syncModeV,
  startedAt: v.number(),
  finishedAt: v.number(),
  outcome: v.union(v.literal("ok"), v.literal("failed")),
  message: v.optional(v.string()),
  ...tallyFields,
});
export type SyncLast = Infer<typeof syncLastV>;

export const integrationSyncFields = {
  source: syncSourceV,
  run: v.union(v.null(), syncRunV),
  last: v.optional(syncLastV),
  /** Start of the last successful run. The next changes-only run asks for records modified after it. */
  okSince: v.optional(v.number()),
  /** When a WooCommerce webhook last changed or confirmed a product or order. */
  lastEventAt: v.optional(v.number()),
};

type SyncRow = { run: SyncRun | null; okSince?: number };

export type StartDecision =
  | { kind: "running"; run: SyncRun }
  | { kind: "start"; run: SyncRun; abandoned: SyncRun | null };

/** Woo stamps a record's modified time when a save starts, so a run re-reads this much before the last success. */
export const CHANGES_OVERLAP_MS = 10 * 60_000;

export function isStale(run: SyncRun, now: number): boolean {
  return now - run.heartbeatAt >= SYNC_STALE_MS;
}

/**
 * A changes-only run needs a previous success to measure from. Without one it
 * becomes a full run. A live run blocks a new one; a stale one is replaced.
 */
export function decideStart(row: SyncRow | null, mode: SyncMode, now: number, id: string): StartDecision {
  if (row?.run && !isStale(row.run, now)) return { kind: "running", run: row.run };
  const effective: SyncMode = mode === "changes" && row?.okSince === undefined ? "full" : mode;
  return {
    kind: "start",
    run: { id, mode: effective, startedAt: now, heartbeatAt: now, pages: 0, processed: 0, created: 0, updated: 0 },
    abandoned: row?.run ?? null,
  };
}

export function advance(run: SyncRun, tally: SyncTally, now: number): SyncRun {
  return {
    ...run,
    heartbeatAt: now,
    pages: run.pages + 1,
    processed: run.processed + tally.processed,
    created: run.created + tally.created,
    updated: run.updated + tally.updated,
  };
}

export function finish(
  run: SyncRun,
  outcome: "ok" | "failed",
  now: number,
  message?: string,
): { run: null; last: SyncLast; okSince?: number } {
  const { heartbeatAt: _heartbeat, ...rest } = run;
  const last: SyncLast = { ...rest, finishedAt: now, outcome, ...(message ? { message: message.slice(0, 500) } : {}) };
  return outcome === "ok" ? { run: null, last, okSince: run.startedAt } : { run: null, last };
}
