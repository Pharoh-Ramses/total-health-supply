import { v } from "convex/values";

import { internal } from "./_generated/api";
import type { Id } from "./_generated/dataModel";
import { mutation, query } from "./_generated/server";
import { applyMovement, packingSlipName } from "./lib/domain";
import { syncListingsForSku } from "./lib/listings";
import { orderChannel, paymentStatus } from "./schema";

function roundCents(amount: number): number {
  return Math.round(amount * 100) / 100;
}

export const list = query({
  args: {},
  handler: async (ctx) => {
    const orders = await ctx.db.query("fulfillmentOrders").take(100);
    const rows = await Promise.all(
      orders.map(async (order) => {
        const storefront = await ctx.db.get(order.storefrontId);
        const lines = await ctx.db
          .query("fulfillmentLines")
          .withIndex("by_order", (q) => q.eq("orderId", order._id))
          .collect();
        const detailed = await Promise.all(
          lines.map(async (line) => {
            const sku = await ctx.db.get(line.skuId);
            return {
              ...line,
              sku: sku?.sku ?? "unknown",
              title: sku?.title ?? "Unknown SKU",
            };
          }),
        );
        const procurementTasks = await ctx.db
          .query("procurementTasks")
          .withIndex("by_order", (q) => q.eq("orderId", order._id))
          .collect();
        return {
          ...order,
          storefrontSlug: storefront?.slug ?? "unknown",
          storefrontName: storefront?.name ?? "Unknown storefront",
          lineCount: lines.length,
          unitCount: lines.reduce((sum, line) => sum + line.quantity, 0),
          lines: detailed,
          procurementTasks,
        };
      }),
    );
    return rows.sort((a, b) => b._creationTime - a._creationTime);
  },
});

export const get = query({
  args: { orderId: v.id("fulfillmentOrders") },
  handler: async (ctx, args) => {
    const order = await ctx.db.get(args.orderId);
    if (!order) return null;
    const storefront = await ctx.db.get(order.storefrontId);
    const lines = await ctx.db
      .query("fulfillmentLines")
      .withIndex("by_order", (q) => q.eq("orderId", order._id))
      .collect();
    const detailed = await Promise.all(
      lines.map(async (line) => {
        const sku = await ctx.db.get(line.skuId);
        return {
          ...line,
          sku: sku?.sku ?? "unknown",
          title: sku?.title ?? "Unknown SKU",
        };
      }),
    );
    const procurementTasks = await ctx.db
      .query("procurementTasks")
      .withIndex("by_order", (q) => q.eq("orderId", order._id))
      .collect();
    return { ...order, storefront, lines: detailed, procurementTasks };
  },
});

export const submit = mutation({
  args: {
    storefrontSlug: v.string(),
    externalOrderId: v.string(),
    shipToName: v.string(),
    shipToAddress1: v.string(),
    shipToAddress2: v.optional(v.string()),
    shipToCity: v.string(),
    shipToState: v.string(),
    shipToPostcode: v.string(),
    shipToCountry: v.optional(v.string()),
    channel: v.optional(orderChannel),
    paymentStatus: v.optional(paymentStatus),
    items: v.array(
      v.object({
        sku: v.string(),
        quantity: v.number(),
        sellUnitPrice: v.optional(v.number()),
      }),
    ),
  },
  handler: async (ctx, args) => {
    const storefront = await ctx.db
      .query("storefronts")
      .withIndex("by_slug", (q) =>
        q.eq("slug", args.storefrontSlug.trim().toLowerCase()),
      )
      .unique();
    if (!storefront || storefront.status !== "active") {
      throw new Error(`Unknown or paused storefront ${args.storefrontSlug}`);
    }

    const existing = await ctx.db
      .query("fulfillmentOrders")
      .withIndex("by_storefront_external", (q) =>
        q
          .eq("storefrontId", storefront._id)
          .eq("externalOrderId", args.externalOrderId.trim()),
      )
      .unique();
    if (existing) {
      return existing._id;
    }

    const client = await ctx.db.get(storefront.clientId);
    if (!client || client.status !== "active") {
      throw new Error("Wholesale client is missing or paused.");
    }

    const location = await ctx.db
      .query("locations")
      .withIndex("by_code", (q) => q.eq("code", "MAIN"))
      .unique();
    if (!location) throw new Error("MAIN warehouse location is missing.");

    const qbRemaining = new Map<Id<"skus">, number>();
    const resolved = [];
    for (const item of args.items) {
      if (item.quantity <= 0) {
        throw new Error(`Invalid quantity for ${item.sku}`);
      }
      const sku = await ctx.db
        .query("skus")
        .withIndex("by_sku", (q) => q.eq("sku", item.sku.trim()))
        .unique();
      if (!sku) throw new Error(`Unknown SKU ${item.sku}`);

      const listing = await ctx.db
        .query("storefrontListings")
        .withIndex("by_storefront_sku", (q) =>
          q.eq("storefrontId", storefront._id).eq("skuId", sku._id),
        )
        .unique();
      if (!listing?.active) {
        throw new Error(`${sku.sku} is not listed on this storefront.`);
      }

      const wholesale = await ctx.db
        .query("wholesalePrices")
        .withIndex("by_client_sku", (q) =>
          q.eq("clientId", client._id).eq("skuId", sku._id),
        )
        .unique();
      if (!wholesale) {
        throw new Error(`No wholesale price for ${sku.sku}.`);
      }

      const seen = qbRemaining.get(sku._id);
      const qbAvailable = Math.max(0, seen ?? sku.qbOnHand ?? 0);
      const shipQty = Math.min(qbAvailable, item.quantity);
      const procureQty = item.quantity - shipQty;
      qbRemaining.set(sku._id, qbAvailable - shipQty);

      resolved.push({
        sku,
        quantity: item.quantity,
        wholesaleUnitPrice: wholesale.unitPrice,
        sellUnitPrice: item.sellUnitPrice ?? wholesale.unitPrice,
        qbOnHandAtOrder: qbAvailable,
        shipQty,
        procureQty,
      });
    }

    const slip = packingSlipName({
      clientName: client.name,
      packingSlipName: client.packingSlipName,
      hideSupplierIdentity: client.hideSupplierIdentity,
    });

    const wholesaleTotal = resolved.reduce(
      (sum, row) => sum + row.wholesaleUnitPrice * row.quantity,
      0,
    );
    const sellTotal = resolved.reduce(
      (sum, row) => sum + row.sellUnitPrice * row.quantity,
      0,
    );
    const anyShip = resolved.some((row) => row.shipQty > 0);

    const orderId = await ctx.db.insert("fulfillmentOrders", {
      storefrontId: storefront._id,
      externalOrderId: args.externalOrderId.trim(),
      status: anyShip ? "reserved" : "received",
      shipToName: args.shipToName.trim(),
      shipToAddress1: args.shipToAddress1.trim(),
      shipToAddress2: args.shipToAddress2,
      shipToCity: args.shipToCity.trim(),
      shipToState: args.shipToState.trim(),
      shipToPostcode: args.shipToPostcode.trim(),
      shipToCountry: args.shipToCountry?.trim() || "US",
      wholesaleTotal: roundCents(wholesaleTotal),
      sellTotal: roundCents(sellTotal),
      channel: args.channel ?? "manual",
      paymentStatus: args.paymentStatus ?? "unpaid",
      packingSlipName: slip.soldBy,
    });

    const touched = new Set<Id<"skus">>();
    for (const row of resolved) {
      if (row.shipQty > 0) {
        const level = await ctx.db
          .query("inventoryLevels")
          .withIndex("by_sku_location", (q) =>
            q.eq("skuId", row.sku._id).eq("locationId", location._id),
          )
          .unique();
        const current = level ?? { onHand: 0, reserved: 0 };
        const next = applyMovement(current, "reserve", row.shipQty);
        if (next.error) throw new Error(next.error);

        if (level) {
          await ctx.db.patch(level._id, next.level);
        } else {
          await ctx.db.insert("inventoryLevels", {
            skuId: row.sku._id,
            locationId: location._id,
            ...next.level,
          });
        }

        await ctx.db.insert("inventoryMovements", {
          skuId: row.sku._id,
          locationId: location._id,
          type: "reserve",
          quantity: row.shipQty,
          fulfillmentOrderId: orderId,
        });
        touched.add(row.sku._id);
      }

      const lineId = await ctx.db.insert("fulfillmentLines", {
        orderId,
        skuId: row.sku._id,
        quantity: row.quantity,
        wholesaleUnitPrice: row.wholesaleUnitPrice,
        qbOnHandAtOrder: row.qbOnHandAtOrder,
        shipQty: row.shipQty,
        procureQty: row.procureQty,
        sellUnitPrice: row.sellUnitPrice,
      });

      if (row.procureQty > 0) {
        await ctx.db.insert("procurementTasks", {
          orderId,
          lineId,
          skuId: row.sku._id,
          quantity: row.procureQty,
          status: "open",
        });
      }
    }

    for (const [skuId, remaining] of qbRemaining) {
      const shipQty = resolved
        .filter((row) => row.sku._id === skuId)
        .reduce((sum, row) => sum + row.shipQty, 0);
      if (shipQty > 0) {
        await ctx.db.patch(skuId, { qbOnHand: remaining });
        touched.add(skuId);
      }
    }

    for (const skuId of touched) {
      await syncListingsForSku(ctx, skuId);
    }

    const externalOrderId = args.externalOrderId.trim();
    await ctx.db.patch(orderId, {
      shipstationSync: "pending",
      shipstationOrderKey: externalOrderId,
    });
    // convex-test fires runAfter(0) on a 1ms timer that writes after the next
    // test replaces the in-memory database. Set SHIPSTATION_TEST_SCHEDULE=1 to
    // exercise the schedule under fake timers.
    const convexTestRuntime = (
      globalThis as { Convex?: { transactionManager?: unknown } }
    ).Convex?.transactionManager;
    if (
      convexTestRuntime == null ||
      process.env.SHIPSTATION_TEST_SCHEDULE === "1"
    ) {
      await ctx.scheduler.runAfter(0, internal.shipstationSync.push, { orderId });
    }

    return orderId;
  },
});

export const ship = mutation({
  args: { orderId: v.id("fulfillmentOrders") },
  handler: async (ctx, args) => {
    const order = await ctx.db.get(args.orderId);
    if (!order) throw new Error("Order not found.");
    if (order.status === "shipped") return;
    if (order.status === "cancelled") {
      throw new Error("Cancelled orders cannot ship.");
    }

    const location = await ctx.db
      .query("locations")
      .withIndex("by_code", (q) => q.eq("code", "MAIN"))
      .unique();
    if (!location) throw new Error("MAIN warehouse location is missing.");

    const lines = await ctx.db
      .query("fulfillmentLines")
      .withIndex("by_order", (q) => q.eq("orderId", order._id))
      .collect();

    const touched = new Set<Id<"skus">>();
    for (const line of lines) {
      if (line.shipQty !== undefined && line.shipQty <= 0) continue;
      const quantity = line.shipQty ?? line.quantity;
      const level = await ctx.db
        .query("inventoryLevels")
        .withIndex("by_sku_location", (q) =>
          q.eq("skuId", line.skuId).eq("locationId", location._id),
        )
        .unique();
      if (!level) throw new Error("Missing inventory level for a shipped line.");
      const next = applyMovement(level, "ship", quantity);
      if (next.error) throw new Error(next.error);
      await ctx.db.patch(level._id, next.level);
      await ctx.db.insert("inventoryMovements", {
        skuId: line.skuId,
        locationId: location._id,
        type: "ship",
        quantity,
        fulfillmentOrderId: order._id,
      });
      touched.add(line.skuId);
    }

    for (const skuId of touched) {
      await syncListingsForSku(ctx, skuId);
    }

    await ctx.db.patch(order._id, { status: "shipped" });
  },
});

export const cancel = mutation({
  args: { orderId: v.id("fulfillmentOrders") },
  handler: async (ctx, args) => {
    const order = await ctx.db.get(args.orderId);
    if (!order) throw new Error("Order not found.");
    if (order.status === "cancelled") return;
    if (order.status === "shipped") {
      throw new Error("Shipped orders cannot be cancelled from the WMS.");
    }

    const location = await ctx.db
      .query("locations")
      .withIndex("by_code", (q) => q.eq("code", "MAIN"))
      .unique();
    if (!location) throw new Error("MAIN warehouse location is missing.");

    const lines = await ctx.db
      .query("fulfillmentLines")
      .withIndex("by_order", (q) => q.eq("orderId", order._id))
      .collect();

    const touched = new Set<Id<"skus">>();
    for (const line of lines) {
      const releaseQty = line.shipQty === undefined ? line.quantity : line.shipQty;
      if (releaseQty > 0) {
        const level = await ctx.db
          .query("inventoryLevels")
          .withIndex("by_sku_location", (q) =>
            q.eq("skuId", line.skuId).eq("locationId", location._id),
          )
          .unique();
        if (level) {
          const next = applyMovement(level, "release", releaseQty);
          if (next.error) throw new Error(next.error);
          await ctx.db.patch(level._id, next.level);
          await ctx.db.insert("inventoryMovements", {
            skuId: line.skuId,
            locationId: location._id,
            type: "release",
            quantity: releaseQty,
            fulfillmentOrderId: order._id,
          });
          touched.add(line.skuId);
        }
      }

      if (line.shipQty !== undefined && line.shipQty > 0) {
        const sku = await ctx.db.get(line.skuId);
        if (!sku) throw new Error("SKU missing while restoring QuickBooks quantity.");
        await ctx.db.patch(sku._id, {
          qbOnHand: (sku.qbOnHand ?? 0) + line.shipQty,
        });
        touched.add(sku._id);
      }
    }

    const tasks = await ctx.db
      .query("procurementTasks")
      .withIndex("by_order", (q) => q.eq("orderId", order._id))
      .collect();
    for (const task of tasks) {
      if (task.status === "open") {
        await ctx.db.patch(task._id, { status: "cancelled" });
      }
    }

    for (const skuId of touched) {
      await syncListingsForSku(ctx, skuId);
    }

    await ctx.db.patch(order._id, { status: "cancelled" });
  },
});
