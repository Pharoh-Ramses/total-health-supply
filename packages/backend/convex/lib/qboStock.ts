import { v, type Infer } from "convex/values";

import { qboEnvironmentV } from "./qbo/protocol";

export const QBO_STOCK_LEASE_MS = 60_000;
export const QBO_AMBIGUOUS_LIMIT = 3;
export const QBO_AMBIGUOUS_WINDOW_MS = 60 * 60_000;
export const QBO_RETRY_DELAY_MS = 5 * 60_000;
const REQUEST_ID_MAX = 50;
const DOC_NUMBER_MAX = 21;

export const postOutcomeV = v.union(
  v.object({ kind: v.literal("posted"), qboTxnId: v.string() }),
  v.object({ kind: v.literal("rejected"), fault: v.string() }),
  v.object({ kind: v.literal("ambiguous"), message: v.string() }),
  v.object({ kind: v.literal("deferred"), message: v.string() }),
  v.object({ kind: v.literal("not_connected") }),
  v.object({ kind: v.literal("company_changed") }),
);

export const qboSourceKindV = v.union(v.literal("receipt"), v.literal("manual"), v.literal("dispatch"));
export type QboSourceKind = Infer<typeof qboSourceKindV>;

export const qboSourceV = v.union(
  v.object({ kind: v.literal("receipt"), receiptId: v.id("receipts") }),
  v.object({ kind: v.literal("manual"), movementId: v.id("inventoryMovements") }),
  v.object({ kind: v.literal("dispatch"), orderId: v.id("fulfillmentOrders") }),
);
export type QboSource = Infer<typeof qboSourceV>;

export const qboBlockReasonV = v.union(
  v.literal("posting_unconfigured"),
  v.literal("item_unmapped"),
  v.literal("not_connected"),
  v.literal("company_changed"),
);
export type QboBlockReason = Infer<typeof qboBlockReasonV>;

export const qboStockStateV = v.union(
  v.object({ kind: v.literal("blocked"), reason: qboBlockReasonV, detail: v.optional(v.string()) }),
  v.object({ kind: v.literal("queued"), notBefore: v.number() }),
  v.object({ kind: v.literal("sending"), attempt: v.number(), leaseUntil: v.number() }),
  v.object({ kind: v.literal("unknown"), attempt: v.number(), since: v.number(), message: v.string() }),
  v.object({ kind: v.literal("posted"), qboTxnId: v.string(), at: v.number() }),
  v.object({ kind: v.literal("rejected"), fault: v.string(), at: v.number() }),
  v.object({ kind: v.literal("review"), why: v.string(), at: v.number() }),
);
export type QboStockState = Infer<typeof qboStockStateV>;

export const qboTargetV = v.object({
  orgId: v.string(),
  environment: qboEnvironmentV,
  realmId: v.string(),
  adjustAccountId: v.string(),
});
export type QboTarget = Infer<typeof qboTargetV>;

export const qboFrozenV = v.object({
  requestId: v.string(),
  docNumber: v.string(),
  body: v.string(),
  firstSentAt: v.number(),
});
export type QboFrozen = Infer<typeof qboFrozenV>;

export const qboPolicyChoiceV = v.union(v.literal("post"), v.literal("skip"));
export type QboPolicyChoice = Infer<typeof qboPolicyChoiceV>;

export type MappedLine = { itemId: string; qtyDiff: number };

/** Intuit allows 50 characters. The suffix marks a staff-approved resend, never an automatic one. */
export function requestIdFor(jobId: string, resends: number): string {
  const id = resends === 0 ? `ths-${jobId}` : `ths-${jobId}-r${resends}`;
  if (id.length > REQUEST_ID_MAX) throw new Error("QuickBooks request id is too long.");
  return id;
}

export function docNumberFor(jobId: string): string {
  return `W-${jobId.slice(-(DOC_NUMBER_MAX - 2))}`;
}

export function inventoryAdjustmentBody(input: {
  adjustAccountId: string;
  txnDate: string;
  docNumber: string;
  note: string;
  lines: MappedLine[];
}): string {
  return JSON.stringify({
    TxnDate: input.txnDate,
    DocNumber: input.docNumber,
    PrivateNote: input.note.slice(0, 4000),
    AdjustAccountRef: { value: input.adjustAccountId },
    Line: input.lines.map((line) => ({
      DetailType: "ItemAdjustmentLineDetail",
      ItemAdjustmentLineDetail: { ItemRef: { value: line.itemId }, QtyDiff: line.qtyDiff },
    })),
  });
}

/** Folds signed per-SKU deltas so one job carries one line per SKU and no zero lines. */
export function netLines<K extends string>(rows: Array<{ skuId: K; qtyDiff: number }>): Array<{ skuId: K; qtyDiff: number }> {
  const totals = new Map<K, number>();
  for (const row of rows) totals.set(row.skuId, (totals.get(row.skuId) ?? 0) + row.qtyDiff);
  return [...totals].filter(([, qtyDiff]) => qtyDiff !== 0).map(([skuId, qtyDiff]) => ({ skuId, qtyDiff }));
}

export type AmbiguousNext = { kind: "unknown" } | { kind: "review"; why: string };

/** After an ambiguous send, decide whether the same request id may go again. */
export function afterAmbiguous(input: { attempt: number; firstSentAt: number; now: number }): AmbiguousNext {
  if (input.attempt >= QBO_AMBIGUOUS_LIMIT) return { kind: "review", why: `${input.attempt} sends had no clear answer from QuickBooks.` };
  if (input.now - input.firstSentAt >= QBO_AMBIGUOUS_WINDOW_MS) return { kind: "review", why: "No clear answer from QuickBooks within an hour." };
  return { kind: "unknown" };
}

export type PostOutcome = Infer<typeof postOutcomeV>;
