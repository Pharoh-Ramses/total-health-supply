import { internal } from "../_generated/api";
import type { Doc, Id } from "../_generated/dataModel";
import type { MutationCtx, QueryCtx } from "../_generated/server";
import type { ShipstationJobState } from "./shipstation";

export async function jobForOrder(ctx: QueryCtx | MutationCtx, orderId: Id<"fulfillmentOrders">) {
  return await ctx.db
    .query("shipstationJobs")
    .withIndex("by_order", (q) => q.eq("orderId", orderId))
    .unique();
}

export function externalShipmentIdFor(order: Doc<"fulfillmentOrders">, storefrontSlug: string): string {
  return order.shipstationOrderKey ?? `${storefrontSlug}-${order.externalOrderId}`;
}

/**
 * One job per order. The external shipment id is fixed here and never changes,
 * so every later send or lookup names the same ShipStation shipment.
 */
export async function enqueueShipment(
  ctx: MutationCtx,
  order: Doc<"fulfillmentOrders">,
  start: "queued" | "unknown",
): Promise<Id<"shipstationJobs">> {
  const existing = await jobForOrder(ctx, order._id);
  if (existing) return existing._id;
  const storefront = await ctx.db.get(order.storefrontId);
  const externalShipmentId = externalShipmentIdFor(order, storefront?.slug ?? "order");
  const now = Date.now();
  const state: ShipstationJobState =
    start === "queued" ? { kind: "queued", notBefore: now } : { kind: "unknown", attempt: 0, since: now };
  const jobId = await ctx.db.insert("shipstationJobs", {
    orderId: order._id,
    externalShipmentId,
    state,
    attempts: 0,
    updatedAt: now,
  });
  if (order.shipstationOrderKey !== externalShipmentId) {
    await ctx.db.patch(order._id, { shipstationOrderKey: externalShipmentId });
  }
  await scheduleDelivery(ctx, jobId, 0);
  return jobId;
}

export async function setJobState(ctx: MutationCtx, jobId: Id<"shipstationJobs">, state: ShipstationJobState, attempts?: number) {
  await ctx.db.patch(jobId, { state, updatedAt: Date.now(), ...(attempts !== undefined ? { attempts } : {}) });
}

export async function scheduleDelivery(ctx: MutationCtx, jobId: Id<"shipstationJobs">, delayMs: number) {
  await ctx.scheduler.runAfter(delayMs, internal.shipstation.deliver, { jobId });
}
