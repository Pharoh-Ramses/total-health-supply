import { internal } from "../_generated/api";
import type { Doc, Id } from "../_generated/dataModel";
import type { MutationCtx, QueryCtx } from "../_generated/server";
import { netLines, type QboSource, type QboStockState } from "./qboStock";
import { moveCounted } from "./queues";

export function sourceKeyOf(source: QboSource): string {
  switch (source.kind) {
    case "receipt":
      return `receipt:${source.receiptId}`;
    case "manual":
      return `manual:${source.movementId}`;
    case "dispatch":
      return `dispatch:${source.orderId}`;
  }
}

export async function postingPolicy(ctx: QueryCtx | MutationCtx) {
  return await ctx.db
    .query("qboPostingPolicy")
    .withIndex("by_key", (q) => q.eq("key", "default"))
    .unique();
}

export function targetOf(policy: Doc<"qboPostingPolicy">) {
  return {
    orgId: policy.orgId,
    environment: policy.environment,
    realmId: policy.realmId,
    adjustAccountId: policy.adjustAccountId,
  };
}

/**
 * Records the QuickBooks delivery owed by one stock change, in the same
 * transaction as the change. With no posting policy the job waits as blocked
 * and nothing is sent. A source kind the policy skips records no job.
 */
export async function enqueueStockJob(
  ctx: MutationCtx,
  input: { source: QboSource; note: string; lines: Array<{ skuId: Id<"skus">; qtyDiff: number }> },
): Promise<Id<"qboStockJobs"> | null> {
  const lines = netLines(input.lines);
  if (lines.length === 0) return null;
  const sourceKey = sourceKeyOf(input.source);
  const existing = await ctx.db
    .query("qboStockJobs")
    .withIndex("by_source_key", (q) => q.eq("sourceKey", sourceKey))
    .unique();
  if (existing) return existing._id;
  const policy = await postingPolicy(ctx);
  if (policy && policy[input.source.kind] === "skip") return null;
  const now = Date.now();
  const state: QboStockState = policy ? { kind: "queued", notBefore: now } : { kind: "blocked", reason: "posting_unconfigured" };
  const jobId = await ctx.db.insert("qboStockJobs", {
    sourceKey,
    source: input.source,
    note: input.note.slice(0, 500),
    lines,
    ...(policy ? { target: targetOf(policy) } : {}),
    state,
    attempts: 0,
    createdAt: now,
    updatedAt: now,
  });
  await moveCounted(ctx, "qbo", undefined, state.kind);
  if (state.kind === "queued") await ctx.scheduler.runAfter(0, internal.qboStock.deliver, { jobId });
  return jobId;
}

export async function setStockJobState(
  ctx: MutationCtx,
  job: Doc<"qboStockJobs">,
  state: QboStockState,
  extra: Partial<Pick<Doc<"qboStockJobs">, "attempts" | "frozen" | "target">> = {},
) {
  await moveCounted(ctx, "qbo", job.state.kind, state.kind);
  await ctx.db.patch(job._id, { state, updatedAt: Date.now(), ...extra });
}
