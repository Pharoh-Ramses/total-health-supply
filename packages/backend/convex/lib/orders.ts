import { v, type Infer } from "convex/values";

import type { ShipstationJobState } from "./shipstation";

export const orderQueueV = v.union(
  v.literal("exception"),
  v.literal("awaiting_payment"),
  v.literal("awaiting_stock"),
  v.literal("ready_to_send"),
  v.literal("in_shipstation"),
  v.literal("label_created"),
  v.literal("dispatched"),
  v.literal("cancelled"),
);
export type OrderQueue = Infer<typeof orderQueueV>;

export const storedExceptionV = v.object({
  kind: v.union(v.literal("needs_shipstation_void"), v.literal("created_after_cancel")),
  message: v.string(),
  at: v.number(),
});
export type StoredException = Infer<typeof storedExceptionV>;

export type OrderExceptionKind =
  | StoredException["kind"]
  | "shipstation_rejected"
  | "missing_measurements"
  | "legacy_unpaid_sent"
  | "legacy_unpaid_task"
  | "legacy_sent_short";

export type OrderException = { kind: OrderExceptionKind; message: string };

export type OrderFacts = {
  status: "received" | "reserved" | "packed" | "shipped" | "cancelled";
  paid: boolean;
  /** True when the order may procure and ship: paid orders, plus Net 30 terms orders that ship before payment arrives. */
  releasedForFulfillment?: boolean;
  stored: StoredException | null;
  legacySent: boolean;
  lines: Array<{ sku: string; quantity: number; reserved: number; unmet: number; weightOz: number | null }>;
  job: ShipstationJobState | null;
  openTaskWhileUnpaid: boolean;
  labelRecorded: boolean;
};

export type OrderView = { queue: OrderQueue; exception: OrderException | null; sendable: boolean };

/** Ship quantity is the reserved part of a line. Legacy lines without it reserved the whole line. */
export function lineQuantities(line: { quantity: number; shipQty?: number; procureQty?: number }) {
  const reserved = line.shipQty ?? line.quantity;
  const unmet = line.procureQty ?? Math.max(0, line.quantity - reserved);
  return { reserved, unmet };
}

export function missingWeights(lines: OrderFacts["lines"]): string[] {
  return lines.filter((line) => line.weightOz === null || !(line.weightOz > 0)).map((line) => line.sku);
}

export function classifyOrder(facts: OrderFacts): OrderView {
  if (facts.status === "cancelled") return closed("cancelled", facts.stored);
  if (facts.status === "shipped") return closed("dispatched", facts.stored);
  const released = facts.releasedForFulfillment ?? facts.paid;
  const unmet = facts.lines.reduce((sum, line) => sum + line.unmet, 0);
  const remote = facts.job?.kind === "created" || facts.legacySent;
  const exception = exceptionFor(facts, released, unmet, remote);
  const sendable = released && unmet === 0 && missingWeights(facts.lines).length === 0;
  if (exception) return { queue: "exception", exception, sendable: false };
  if (!released) return { queue: "awaiting_payment", exception: null, sendable };
  if (unmet > 0) return { queue: "awaiting_stock", exception: null, sendable };
  if (remote) return { queue: facts.labelRecorded ? "label_created" : "in_shipstation", exception: null, sendable };
  return { queue: "ready_to_send", exception: null, sendable };
}

function closed(queue: "cancelled" | "dispatched", stored: StoredException | null): OrderView {
  if (!stored) return { queue, exception: null, sendable: false };
  const message = queue === "dispatched"
    ? "This order was dispatched with a cancellation request on file. Review the shipment with your lead."
    : stored.message;
  return { queue: "exception", exception: { kind: stored.kind, message }, sendable: false };
}

function exceptionFor(facts: OrderFacts, released: boolean, unmet: number, remote: boolean): OrderException | null {
  if (facts.stored) return { kind: facts.stored.kind, message: facts.stored.message };
  if (facts.job?.kind === "rejected") return { kind: "shipstation_rejected", message: facts.job.message };
  if (!released && remote) {
    return { kind: "legacy_unpaid_sent", message: "ShipStation has this shipment but the order is not paid." };
  }
  if (!released && facts.openTaskWhileUnpaid) {
    return { kind: "legacy_unpaid_task", message: "A purchasing task exists for an unpaid order." };
  }
  if (remote && unmet > 0) {
    return { kind: "legacy_sent_short", message: "ShipStation has this shipment but some units are not reserved yet." };
  }
  const missing = missingWeights(facts.lines);
  if (released && unmet === 0 && !remote && missing.length > 0) {
    return { kind: "missing_measurements", message: `Add a weight before sending: ${missing.join(", ")}.` };
  }
  return null;
}
