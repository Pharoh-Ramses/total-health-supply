import type { MutationCtx, QueryCtx } from "../_generated/server";
import { INTAKE_KINDS, type IntakeKind } from "../intakePayload";

export const COUNTED = {
  order: ["exception", "awaiting_payment", "awaiting_stock", "ready_to_send", "in_shipstation", "label_created"],
  task: ["open", "ordered"],
  qbo: ["blocked", "queued", "sending", "unknown", "rejected", "review"],
  checkout: ["held"],
  stock: ["low"],
} as const;

export type CountedDomain = keyof typeof COUNTED;
const INITIALIZED = "_initialized";

function key(domain: CountedDomain, queue: string): string {
  return `${domain}:${queue}`;
}

async function bump(ctx: MutationCtx, counterKey: string, delta: number) {
  const row = await ctx.db
    .query("queueCounts")
    .withIndex("by_key", (q) => q.eq("key", counterKey))
    .unique();
  if (row) await ctx.db.patch(row._id, { count: row.count + delta });
  else await ctx.db.insert("queueCounts", { key: counterKey, count: delta });
}

/**
 * Moves one record between queues and keeps the exact count for each queue in
 * the same transaction. `previous` is the queue stored on the record, or
 * undefined for a row the counters have never seen.
 */
export async function moveCounted(
  ctx: MutationCtx,
  domain: CountedDomain,
  previous: string | undefined,
  next: string | undefined,
) {
  if (previous === next) return;
  const counted = COUNTED[domain] as readonly string[];
  if (previous !== undefined && counted.includes(previous)) await bump(ctx, key(domain, previous), -1);
  if (next !== undefined && counted.includes(next)) await bump(ctx, key(domain, next), 1);
}

export type Totals =
  | { kind: "uninitialized" }
  | { kind: "counted"; counts: { [D in CountedDomain]: Record<(typeof COUNTED)[D][number], number> } };

export async function readTotals(ctx: QueryCtx): Promise<Totals> {
  const marker = await ctx.db
    .query("queueCounts")
    .withIndex("by_key", (q) => q.eq("key", INITIALIZED))
    .unique();
  if (!marker) return { kind: "uninitialized" };
  const counts: Record<string, Record<string, number>> = {};
  for (const domain of Object.keys(COUNTED) as CountedDomain[]) {
    counts[domain] = {};
    for (const queue of COUNTED[domain]) {
      const row = await ctx.db
        .query("queueCounts")
        .withIndex("by_key", (q) => q.eq("key", key(domain, queue)))
        .unique();
      counts[domain][queue] = row?.count ?? 0;
    }
  }
  return { kind: "counted", counts: counts as Extract<Totals, { kind: "counted" }>["counts"] };
}

export async function markInitialized(ctx: MutationCtx) {
  const marker = await ctx.db
    .query("queueCounts")
    .withIndex("by_key", (q) => q.eq("key", INITIALIZED))
    .unique();
  if (!marker) await ctx.db.insert("queueCounts", { key: INITIALIZED, count: 1 });
}

export function intakeNewKey(kind: IntakeKind): string {
  return `intake:new:${kind}`;
}

export async function bumpIntakeNew(
  ctx: MutationCtx,
  kind: IntakeKind,
  delta: number,
) {
  if (delta === 0) return;
  const counterKey = intakeNewKey(kind);
  const row = await ctx.db
    .query("queueCounts")
    .withIndex("by_key", (q) => q.eq("key", counterKey))
    .unique();
  if (row) {
    await ctx.db.patch(row._id, { count: Math.max(0, row.count + delta) });
  } else if (delta > 0) {
    await ctx.db.insert("queueCounts", { key: counterKey, count: delta });
  }
}

export async function setIntakeNew(
  ctx: MutationCtx,
  kind: IntakeKind,
  count: number,
) {
  const counterKey = intakeNewKey(kind);
  const row = await ctx.db
    .query("queueCounts")
    .withIndex("by_key", (q) => q.eq("key", counterKey))
    .unique();
  if (row) await ctx.db.patch(row._id, { count });
  else await ctx.db.insert("queueCounts", { key: counterKey, count });
}

export async function readIntakeNewCounts(
  ctx: QueryCtx,
): Promise<{ new: Record<IntakeKind, number>; newTotal: number }> {
  const entries = await Promise.all(
    INTAKE_KINDS.map(async (kind) => {
      const row = await ctx.db
        .query("queueCounts")
        .withIndex("by_key", (q) => q.eq("key", intakeNewKey(kind)))
        .unique();
      return [kind, row?.count ?? 0] as const;
    }),
  );
  const byKind: Record<IntakeKind, number> = {
    contact: 0,
    quote: 0,
    individual: 0,
    credit_application: 0,
  };
  let newTotal = 0;
  for (const [kind, count] of entries) {
    byKind[kind] = count;
    newTotal += count;
  }
  return { new: byKind, newTotal };
}
