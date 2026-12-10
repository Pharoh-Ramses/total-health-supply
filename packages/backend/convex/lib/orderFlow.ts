import type { Doc, Id } from "../_generated/dataModel";
import type { MutationCtx, QueryCtx } from "../_generated/server";
import { classifyOrder, lineQuantities, type OrderFacts, type OrderView } from "./orders";
import { moveCounted } from "./queues";
import { enqueueShipment, jobForOrder } from "./shipstationJobs";
import { available, mainLevel, moveStock } from "./stock";

export type PaymentEvidence = NonNullable<Doc<"fulfillmentOrders">["paymentEvidence"]>;
type TaskStatus = Doc<"procurementTasks">["status"];

/** Paid orders and Net 30 terms orders are released to procure, receive, and ship. */
export function isReleasedForFulfillment(
  order: Pick<Doc<"fulfillmentOrders">, "paymentStatus" | "paymentTerms">,
): boolean {
  return order.paymentStatus === "paid" || order.paymentTerms !== undefined;
}

export async function loadOrderFacts(ctx: QueryCtx | MutationCtx, order: Doc<"fulfillmentOrders">) {
  const lines = await ctx.db
    .query("fulfillmentLines")
    .withIndex("by_order", (q) => q.eq("orderId", order._id))
    .collect();
  const skus = await Promise.all(lines.map((line) => ctx.db.get(line.skuId)));
  const job = await jobForOrder(ctx, order._id);
  const tasks = await ctx.db
    .query("procurementTasks")
    .withIndex("by_order", (q) => q.eq("orderId", order._id))
    .collect();
  const shipments = await ctx.db
    .query("shipments")
    .withIndex("by_order", (q) => q.eq("orderId", order._id))
    .collect();
  const paid = order.paymentStatus === "paid";
  const releasedForFulfillment = isReleasedForFulfillment(order);
  const facts: OrderFacts = {
    status: order.status,
    paid,
    releasedForFulfillment,
    stored: order.exception ?? null,
    legacySent: job === null && Boolean(order.shipstationOrderId),
    lines: lines.map((line, index) => ({
      sku: skus[index]?.sku ?? "unknown",
      quantity: line.quantity,
      ...lineQuantities(line),
      weightOz: skus[index]?.weightOz ?? null,
    })),
    job: job?.state ?? null,
    openTaskWhileUnpaid: !releasedForFulfillment && tasks.some((task) => task.status === "open" || task.status === "ordered"),
    labelRecorded: shipments.some((row) => row.state === "label_created" || (row.state === undefined && !row.voided && Boolean(row.trackingNumber))),
  };
  return { lines, skus, job, tasks, shipments, facts, view: classifyOrder(facts) };
}

/**
 * Recomputes the order's queue, keeps the exact counters in step, and opens the
 * ShipStation job the first time the order is paid, fully reserved, and measured.
 */
export async function refreshOrder(ctx: MutationCtx, orderId: Id<"fulfillmentOrders">): Promise<OrderView> {
  const order = await ctx.db.get(orderId);
  if (!order) throw new Error("Order not found.");
  const loaded = await loadOrderFacts(ctx, order);
  const view = loaded.view;
  if (view.queue === "ready_to_send" && view.sendable && loaded.job === null && !loaded.facts.legacySent) {
    const legacyAttempt = order.shipstationSync === "pending" || order.shipstationSync === "failed";
    await enqueueShipment(ctx, order, legacyAttempt ? "unknown" : "queued");
  }
  if (order.queue !== view.queue) {
    await moveCounted(ctx, "order", order.queue, view.queue);
    await ctx.db.patch(order._id, { queue: view.queue });
  }
  return view;
}

export async function setTaskStatus(ctx: MutationCtx, task: Doc<"procurementTasks">, status: TaskStatus, extra: { receivedQty?: number; quantity?: number } = {}) {
  await moveCounted(ctx, "task", task.queue, status);
  await ctx.db.patch(task._id, { status, queue: status, ...extra });
}

async function openTask(ctx: MutationCtx, order: Doc<"fulfillmentOrders">, line: Doc<"fulfillmentLines">, unmet: number) {
  const tasks = await ctx.db
    .query("procurementTasks")
    .withIndex("by_line", (q) => q.eq("lineId", line._id))
    .collect();
  const live = tasks.find((task) => task.status === "open" || task.status === "ordered");
  if (live) {
    const needed = (live.receivedQty ?? 0) + unmet;
    if (live.quantity !== needed || live.queue !== live.status) await setTaskStatus(ctx, live, live.status, { quantity: needed });
    return;
  }
  await ctx.db.insert("procurementTasks", {
    orderId: order._id,
    lineId: line._id,
    skuId: line.skuId,
    quantity: unmet,
    status: "open",
    queue: "open",
    receivedQty: 0,
  });
  await moveCounted(ctx, "task", undefined, "open");
}

/** Reserves up to `wanted` free units to one line and moves them from procure to ship. */
async function reserveToLine(
  ctx: MutationCtx,
  line: Doc<"fulfillmentLines">,
  wanted: number,
  cause: { orderId: Id<"fulfillmentOrders">; receiptId?: Id<"receipts">; actorId?: string },
): Promise<number> {
  const { reserved, unmet } = lineQuantities(line);
  const take = Math.min(wanted, unmet, available(await mainLevel(ctx, line.skuId)));
  if (take <= 0) return 0;
  await moveStock(ctx, { skuId: line.skuId, effect: { kind: "reserve", quantity: take }, cause });
  await ctx.db.patch(line._id, { shipQty: reserved + take, procureQty: unmet - take });
  return take;
}

/**
 * Releases a Net 30 terms order directly into fulfillment without marking it paid:
 * any unmet procure quantity becomes a purchasing task and the order advances to
 * awaiting_stock or ready_to_send.
 */
export async function releaseOrderForFulfillment(
  ctx: MutationCtx,
  orderId: Id<"fulfillmentOrders">,
): Promise<OrderView> {
  const order = await ctx.db.get(orderId);
  if (!order) throw new Error("Order not found.");
  const lines = await ctx.db
    .query("fulfillmentLines")
    .withIndex("by_order", (q) => q.eq("orderId", order._id))
    .collect();
  const open = order.status !== "cancelled" && order.status !== "shipped";
  for (const line of open ? lines : []) {
    const unmet = lineQuantities(line).unmet;
    if (unmet > 0) await openTask(ctx, order, line, unmet);
  }
  return await refreshOrder(ctx, orderId);
}

/**
 * Settles payment once. Free stock covers waiting procure quantity first; only
 * what is still uncovered becomes procurement tasks. A repeat call converges.
 */
export async function applyPayment(
  ctx: MutationCtx,
  orderId: Id<"fulfillmentOrders">,
  evidence: PaymentEvidence,
): Promise<"paid" | "already_paid"> {
  const order = await ctx.db.get(orderId);
  if (!order) throw new Error("Order not found.");
  if (order.paymentStatus === "paid") {
    await refreshOrder(ctx, orderId);
    return "already_paid";
  }
  await ctx.db.patch(order._id, { paymentStatus: "paid", paidAt: evidence.at, paymentEvidence: evidence });
  const lines = await ctx.db
    .query("fulfillmentLines")
    .withIndex("by_order", (q) => q.eq("orderId", order._id))
    .collect();
  const actorId = evidence.kind === "staff" ? evidence.actorId : undefined;
  const open = order.status !== "cancelled" && order.status !== "shipped";
  for (const line of open ? lines : []) {
    await reserveToLine(ctx, line, Number.MAX_SAFE_INTEGER, { orderId: order._id, actorId });
    const fresh = await ctx.db.get(line._id);
    const unmet = fresh ? lineQuantities(fresh).unmet : 0;
    if (fresh && unmet > 0) await openTask(ctx, order, fresh, unmet);
  }
  await refreshOrder(ctx, orderId);
  return "paid";
}

export type Allocation = { orderId: Id<"fulfillmentOrders">; skuId: Id<"skus">; quantity: number };

/**
 * Gives received units to the oldest released (paid or Net 30 terms) unmet demand
 * for the SKU. Unreleased unpaid procure quantity is not demand yet, so those units stay free.
 */
export async function allocateReceived(
  ctx: MutationCtx,
  input: { skuId: Id<"skus">; units: number; receiptId: Id<"receipts">; actorId: string },
): Promise<Allocation[]> {
  const demand = [
    ...(await ctx.db
      .query("procurementTasks")
      .withIndex("by_sku_status", (q) => q.eq("skuId", input.skuId).eq("status", "open"))
      .collect()),
    ...(await ctx.db
      .query("procurementTasks")
      .withIndex("by_sku_status", (q) => q.eq("skuId", input.skuId).eq("status", "ordered"))
      .collect()),
  ].sort((a, b) => a._creationTime - b._creationTime);
  let remaining = input.units;
  const allocations: Allocation[] = [];
  for (const task of demand) {
    if (remaining <= 0) break;
    const order = await ctx.db.get(task.orderId);
    if (!order || !isReleasedForFulfillment(order) || order.status === "cancelled" || order.status === "shipped") continue;
    const line = await ctx.db.get(task.lineId);
    if (!line) continue;
    const take = await reserveToLine(ctx, line, remaining, { orderId: order._id, receiptId: input.receiptId, actorId: input.actorId });
    if (take === 0) continue;
    remaining -= take;
    allocations.push({ orderId: order._id, skuId: input.skuId, quantity: take });
    const fresh = await ctx.db.get(line._id);
    const done = fresh === null || lineQuantities(fresh).unmet === 0;
    await setTaskStatus(ctx, task, done ? "received" : task.status, { receivedQty: (task.receivedQty ?? 0) + take });
    await refreshOrder(ctx, order._id);
  }
  return allocations;
}
