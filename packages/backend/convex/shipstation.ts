import { v } from "convex/values";

import { internal } from "./_generated/api";
import type { Doc, Id } from "./_generated/dataModel";
import {
  internalAction,
  internalMutation,
  type MutationCtx,
} from "./_generated/server";
import { actorV, refuse } from "./lib/command";
import { classifyOrder } from "./lib/orders";
import { loadOrderFacts, refreshOrder } from "./lib/orderFlow";
import {
  SHIPSTATION_LEASE_MS,
  SHIPSTATION_REQUEST_TIMEOUT_MS,
  buildShipmentBody,
  readCreateReply,
  readLookupReply,
  shipstationBase,
  type PushOrder,
} from "./lib/shipstation";
import {
  enqueueShipment,
  scheduleDelivery,
  setJobState,
} from "./lib/shipstationJobs";

const MAX_BACKOFF_MS = 60 * 60_000;

function backoff(attempt: number): number {
  return Math.min(MAX_BACKOFF_MS, 60_000 * 2 ** Math.max(0, attempt - 1));
}

const claimV = v.union(
  v.object({ kind: v.literal("skip"), reason: v.string() }),
  v.object({
    kind: v.literal("lookup"),
    attempt: v.number(),
    externalShipmentId: v.string(),
  }),
  v.object({
    kind: v.literal("create"),
    attempt: v.number(),
    order: v.object({
      externalShipmentId: v.string(),
      shipmentNumber: v.string(),
      shipTo: v.object({
        name: v.string(),
        address1: v.string(),
        address2: v.optional(v.string()),
        city: v.string(),
        state: v.string(),
        postcode: v.string(),
        country: v.string(),
      }),
      lines: v.array(
        v.object({
          sku: v.string(),
          title: v.string(),
          quantity: v.number(),
          unitPrice: v.number(),
          weightOz: v.number(),
        }),
      ),
    }),
  }),
);

async function pushOrder(
  ctx: MutationCtx,
  job: Doc<"shipstationJobs">,
  order: Doc<"fulfillmentOrders">,
): Promise<PushOrder> {
  const { lines, skus } = await loadOrderFacts(ctx, order);
  return {
    externalShipmentId: job.externalShipmentId,
    shipmentNumber: order.externalOrderId,
    shipTo: {
      name: order.shipToName,
      address1: order.shipToAddress1,
      ...(order.shipToAddress2 ? { address2: order.shipToAddress2 } : {}),
      city: order.shipToCity,
      state: order.shipToState,
      postcode: order.shipToPostcode,
      country: order.shipToCountry,
    },
    lines: lines.map((line, index) => ({
      sku: skus[index]?.sku ?? "unknown",
      title: skus[index]?.title ?? "Unknown SKU",
      quantity: line.shipQty ?? line.quantity,
      unitPrice: line.sellUnitPrice ?? line.wholesaleUnitPrice,
      weightOz: skus[index]?.weightOz ?? 0,
    })),
  };
}

/**
 * Takes the job for one attempt. Queued jobs create; unknown jobs and expired
 * leases look up the fixed external id first, so a lost reply never posts twice.
 * Readiness is checked again here, right before anything leaves.
 */
export const claim = internalMutation({
  args: { jobId: v.id("shipstationJobs") },
  returns: claimV,
  handler: async (ctx, args) => {
    const job = await ctx.db.get(args.jobId);
    if (!job) return { kind: "skip" as const, reason: "missing" };
    const now = Date.now();
    const state = job.state;
    const runnable =
      (state.kind === "queued" && state.notBefore <= now) ||
      state.kind === "unknown" ||
      (state.kind === "sending" && state.leaseUntil <= now);
    if (!runnable) return { kind: "skip" as const, reason: state.kind };
    const attempt = job.attempts + 1;
    const leaseUntil = now + SHIPSTATION_LEASE_MS;
    if (state.kind !== "queued") {
      await setJobState(
        ctx,
        job._id,
        { kind: "sending", attempt, leaseUntil, mode: "lookup" },
        attempt,
      );
      return {
        kind: "lookup" as const,
        attempt,
        externalShipmentId: job.externalShipmentId,
      };
    }
    const order = await ctx.db.get(job.orderId);
    if (!order || order.status === "cancelled" || order.status === "shipped") {
      await setJobState(ctx, job._id, {
        kind: "withdrawn",
        at: now,
        note: "Order closed before sending.",
      });
      return { kind: "skip" as const, reason: "closed" };
    }
    const { view } = await loadOrderFacts(ctx, order);
    if (!view.sendable) {
      await setJobState(ctx, job._id, {
        kind: "withdrawn",
        at: now,
        note: "Order was not ready when the send started.",
      });
      await refreshOrder(ctx, order._id);
      return { kind: "skip" as const, reason: "not_ready" };
    }
    await setJobState(
      ctx,
      job._id,
      { kind: "sending", attempt, leaseUntil, mode: "create" },
      attempt,
    );
    return {
      kind: "create" as const,
      attempt,
      order: await pushOrder(ctx, job, order),
    };
  },
});

const outcomeV = v.union(
  v.object({ kind: v.literal("created"), shipmentId: v.string() }),
  v.object({ kind: v.literal("absent") }),
  v.object({ kind: v.literal("rejected"), message: v.string() }),
  v.object({ kind: v.literal("unknown"), message: v.string() }),
);

export const settle = internalMutation({
  args: {
    jobId: v.id("shipstationJobs"),
    attempt: v.number(),
    outcome: outcomeV,
  },
  returns: v.union(
    v.literal("stale"),
    v.literal("settled"),
    v.literal("requeued"),
  ),
  handler: async (ctx, args) => {
    const job = await ctx.db.get(args.jobId);
    if (
      !job ||
      job.state.kind !== "sending" ||
      job.state.attempt !== args.attempt
    )
      return "stale" as const;
    const now = Date.now();
    const outcome = args.outcome;
    switch (outcome.kind) {
      case "created": {
        await setJobState(ctx, job._id, {
          kind: "created",
          shipmentId: outcome.shipmentId,
          at: now,
        });
        const order = await ctx.db.get(job.orderId);
        if (order) {
          await ctx.db.patch(order._id, {
            shipstationOrderId: outcome.shipmentId,
          });
          if (order.status === "cancelled") {
            await ctx.db.patch(order._id, {
              exception: {
                kind: "created_after_cancel",
                message:
                  "ShipStation created this shipment after the order was cancelled. Void it in ShipStation.",
                at: now,
              },
            });
          }
          await refreshOrder(ctx, order._id);
        }
        return "settled" as const;
      }
      case "absent":
        await setJobState(ctx, job._id, { kind: "queued", notBefore: now });
        return "requeued" as const;
      case "rejected":
        await setJobState(ctx, job._id, {
          kind: "rejected",
          attempt: args.attempt,
          message: outcome.message.slice(0, 500),
        });
        await refreshOrder(ctx, job.orderId);
        return "settled" as const;
      case "unknown":
        await setJobState(ctx, job._id, {
          kind: "unknown",
          attempt: args.attempt,
          since: now,
        });
        await scheduleDelivery(ctx, job._id, backoff(args.attempt));
        return "settled" as const;
    }
  },
});

function shipstationConfig(): {
  apiKey: string;
  warehouseId: string;
  storeId: string | null;
  base: string;
} | null {
  const apiKey = process.env.SHIPSTATION_API_KEY?.trim();
  const warehouseId = process.env.SHIPSTATION_WAREHOUSE_ID?.trim();
  if (!apiKey || !warehouseId) return null;
  return {
    apiKey,
    warehouseId,
    storeId: process.env.SHIPSTATION_STORE_ID?.trim() || null,
    base: shipstationBase(process.env.SHIPSTATION_API_URL),
  };
}

async function call(
  url: string,
  init: RequestInit,
): Promise<{ status: number; text: string } | null> {
  try {
    const response = await fetch(url, {
      ...init,
      signal: AbortSignal.timeout(SHIPSTATION_REQUEST_TIMEOUT_MS),
    });
    return { status: response.status, text: await response.text() };
  } catch {
    return null;
  }
}

/** Runs claimed attempts until the job settles. Without ShipStation settings, jobs wait queued. */
export const deliver = internalAction({
  args: { jobId: v.id("shipstationJobs") },
  returns: v.null(),
  handler: async (ctx, args) => {
    const config = shipstationConfig();
    if (!config) return null;
    const headers = {
      "API-Key": config.apiKey,
      Accept: "application/json",
      "Content-Type": "application/json",
    };
    for (let round = 0; round < 2; round += 1) {
      const claimed = await ctx.runMutation(internal.shipstation.claim, {
        jobId: args.jobId,
      });
      if (claimed.kind === "skip") return null;
      if (claimed.kind === "lookup") {
        const reply = await call(
          `${config.base}/v2/shipments/external_shipment_id/${encodeURIComponent(claimed.externalShipmentId)}`,
          { method: "GET", headers },
        );
        const found = reply
          ? readLookupReply(reply.status, reply.text)
          : {
              kind: "unknown" as const,
              message: "ShipStation did not answer.",
            };
        const outcome =
          found.kind === "found"
            ? { kind: "created" as const, shipmentId: found.shipmentId }
            : found;
        const settled = await ctx.runMutation(internal.shipstation.settle, {
          jobId: args.jobId,
          attempt: claimed.attempt,
          outcome,
        });
        if (settled !== "requeued") return null;
        continue;
      }
      const reply = await call(`${config.base}/v2/shipments`, {
        method: "POST",
        headers,
        body: JSON.stringify(
          buildShipmentBody(claimed.order, {
            warehouseId: config.warehouseId,
            storeId: config.storeId,
          }),
        ),
      });
      const outcome = reply
        ? readCreateReply(reply.status, reply.text)
        : { kind: "unknown" as const, message: "ShipStation did not answer." };
      await ctx.runMutation(internal.shipstation.settle, {
        jobId: args.jobId,
        attempt: claimed.attempt,
        outcome,
      });
      return null;
    }
    return null;
  },
});

/** Cron: an expired lease or a waiting job gets another attempt. Bounded per run. */
export const sweep = internalMutation({
  args: {},
  returns: v.number(),
  handler: async (ctx) => {
    const now = Date.now();
    let scheduled = 0;
    for (const kind of ["sending", "queued"] as const) {
      const jobs = await ctx.db
        .query("shipstationJobs")
        .withIndex("by_state", (q) => q.eq("state.kind", kind))
        .take(50);
      for (const job of jobs) {
        const due =
          (job.state.kind === "sending" && job.state.leaseUntil <= now) ||
          (job.state.kind === "queued" && job.state.notBefore <= now);
        if (!due) continue;
        await scheduleDelivery(ctx, job._id, 0);
        scheduled += 1;
      }
    }
    return scheduled;
  },
});

export const retrySend = internalMutation({
  args: { actor: actorV, orderId: v.id("fulfillmentOrders") },
  handler: async (ctx, args) => {
    const order = await ctx.db.get(args.orderId);
    if (!order) refuse("not_found", "Order not found.");
    const { job, view, facts } = await loadOrderFacts(ctx, order);
    if (facts.legacySent)
      refuse("already_sent", "ShipStation already has this shipment.");
    if (job?.state.kind === "created")
      refuse("already_sent", "ShipStation already has this shipment.");
    if (
      job?.state.kind === "unknown" ||
      (job?.state.kind === "sending" && job.state.leaseUntil <= Date.now())
    ) {
      await scheduleDelivery(ctx, job._id, 0);
      return { kind: "checking" as const };
    }
    if (job?.state.kind === "sending" || job?.state.kind === "queued")
      return { kind: "already_queued" as const };
    const readiness =
      job?.state.kind === "rejected"
        ? classifyOrder({ ...facts, job: null })
        : view;
    if (!readiness.sendable)
      refuse(
        "not_ready",
        readiness.exception?.message ??
          "The order is not paid, fully reserved, and measured yet.",
      );
    if (job) {
      await setJobState(ctx, job._id, {
        kind: "queued",
        notBefore: Date.now(),
      });
      await scheduleDelivery(ctx, job._id, 0);
    } else {
      await enqueueShipment(ctx, order, "queued");
    }
    await refreshOrder(ctx, order._id);
    return { kind: "queued" as const };
  },
});

const labelV = v.object({
  shipstationShipmentId: v.optional(v.string()),
  orderKey: v.optional(v.string()),
  orderNumber: v.optional(v.string()),
  carrierCode: v.optional(v.string()),
  trackingNumber: v.optional(v.string()),
  shipDate: v.optional(v.string()),
  voided: v.optional(v.boolean()),
});

function trimmed(value: string | undefined): string | undefined {
  const next = value?.trim();
  return next ? next : undefined;
}

async function orderForLabel(
  ctx: MutationCtx,
  label: { orderKey?: string; orderNumber?: string },
) {
  const orderKey = trimmed(label.orderKey);
  if (orderKey) {
    const byKey = await ctx.db
      .query("fulfillmentOrders")
      .withIndex("by_shipstation_order_key", (q) =>
        q.eq("shipstationOrderKey", orderKey),
      )
      .first();
    if (byKey) return byKey;
  }
  const orderNumber = trimmed(label.orderNumber);
  if (!orderNumber) return null;
  const storefronts = await ctx.db.query("storefronts").take(64);
  for (const storefront of storefronts) {
    const order = await ctx.db
      .query("fulfillmentOrders")
      .withIndex("by_storefront_external", (q) =>
        q.eq("storefrontId", storefront._id).eq("externalOrderId", orderNumber),
      )
      .unique();
    if (order) return order;
  }
  return null;
}

/**
 * Records ShipStation label and tracking facts. A label is not a dispatch:
 * this never consumes stock or closes the order.
 */
export const recordLabels = internalMutation({
  args: { labels: v.array(labelV) },
  returns: v.object({ applied: v.number(), unmatched: v.number() }),
  handler: async (ctx, args) => {
    let applied = 0;
    let unmatched = 0;
    const touched = new Set<Id<"fulfillmentOrders">>();
    for (const label of args.labels) {
      const order = await orderForLabel(ctx, label);
      if (!order) {
        unmatched += 1;
        continue;
      }
      const shipmentId = trimmed(label.shipstationShipmentId);
      const trackingNumber = trimmed(label.trackingNumber);
      const rows = await ctx.db
        .query("shipments")
        .withIndex("by_order", (q) => q.eq("orderId", order._id))
        .collect();
      const existing = rows.find(
        (row) =>
          (shipmentId && row.shipstationShipmentId === shipmentId) ||
          (trackingNumber && row.trackingNumber === trackingNumber),
      );
      const voided = label.voided === true;
      const carrierCode = trimmed(label.carrierCode);
      const shipDate = trimmed(label.shipDate);
      const fields = {
        orderId: order._id,
        ...(shipmentId ? { shipstationShipmentId: shipmentId } : {}),
        ...(carrierCode ? { carrierCode } : {}),
        ...(trackingNumber ? { trackingNumber } : {}),
        ...(shipDate ? { shipDate } : {}),
        voided,
        state: voided ? ("voided" as const) : ("label_created" as const),
      };
      if (existing) await ctx.db.patch(existing._id, fields);
      else await ctx.db.insert("shipments", fields);
      applied += 1;
      touched.add(order._id);
    }
    for (const orderId of touched) await refreshOrder(ctx, orderId);
    return { applied, unmatched };
  },
});
