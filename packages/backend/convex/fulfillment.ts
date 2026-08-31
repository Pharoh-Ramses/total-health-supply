import { v } from "convex/values";

import { mutation, query } from "./_generated/server";
import { applyMovement, availableQuantity, packingSlipName } from "./lib/domain";
import { syncListingsForSku } from "./lib/listings";
import { requireStaff } from "./lib/staff";
import type { Id } from "./_generated/dataModel";

export const list = query({
  args: {},
  handler: async (ctx) => {
    await requireStaff(ctx);
    const orders = await ctx.db.query("fulfillmentOrders").take(100);
    const rows = await Promise.all(
      orders.map(async (order) => {
        const storefront = await ctx.db.get(order.storefrontId);
        const lines = await ctx.db
          .query("fulfillmentLines")
          .withIndex("by_order", (q) => q.eq("orderId", order._id))
          .collect();
        return {
          ...order,
          storefrontSlug: storefront?.slug ?? "unknown",
          storefrontName: storefront?.name ?? "Unknown storefront",
          lineCount: lines.length,
          unitCount: lines.reduce((sum, line) => sum + line.quantity, 0),
        };
      }),
    );
    return rows.sort((a, b) => b._creationTime - a._creationTime);
  },
});

export const get = query({
  args: { orderId: v.id("fulfillmentOrders") },
  handler: async (ctx, args) => {
    await requireStaff(ctx);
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
    return { ...order, storefront, lines: detailed };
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
    items: v.array(
      v.object({
        sku: v.string(),
        quantity: v.number(),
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

      const level = await ctx.db
        .query("inventoryLevels")
        .withIndex("by_sku_location", (q) =>
          q.eq("skuId", sku._id).eq("locationId", location._id),
        )
        .unique();
      const current = level ?? { onHand: 0, reserved: 0 };
      if (availableQuantity(current) < item.quantity) {
        throw new Error(`Insufficient stock for ${sku.sku}.`);
      }

      resolved.push({ sku, listing, wholesale, level, quantity: item.quantity });
    }

    const slip = packingSlipName({
      clientName: client.name,
      packingSlipName: client.packingSlipName,
      hideSupplierIdentity: client.hideSupplierIdentity,
    });

    const wholesaleTotal = resolved.reduce(
      (sum, row) => sum + row.wholesale.unitPrice * row.quantity,
      0,
    );

    const orderId = await ctx.db.insert("fulfillmentOrders", {
      storefrontId: storefront._id,
      externalOrderId: args.externalOrderId.trim(),
      status: "reserved",
      shipToName: args.shipToName.trim(),
      shipToAddress1: args.shipToAddress1.trim(),
      shipToAddress2: args.shipToAddress2,
      shipToCity: args.shipToCity.trim(),
      shipToState: args.shipToState.trim(),
      shipToPostcode: args.shipToPostcode.trim(),
      shipToCountry: args.shipToCountry?.trim() || "US",
      wholesaleTotal: Math.round(wholesaleTotal * 100) / 100,
      packingSlipName: slip.soldBy,
    });

    for (const row of resolved) {
      const current = row.level ?? { onHand: 0, reserved: 0 };
      const next = applyMovement(current, "reserve", row.quantity);
      if (next.error) throw new Error(next.error);

      if (row.level) {
        await ctx.db.patch(row.level._id, next.level);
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
        quantity: row.quantity,
        fulfillmentOrderId: orderId,
      });

      await ctx.db.insert("fulfillmentLines", {
        orderId,
        skuId: row.sku._id,
        quantity: row.quantity,
        wholesaleUnitPrice: row.wholesale.unitPrice,
      });
    }

    const touched = new Set(resolved.map((row) => row.sku._id));
    for (const skuId of touched) {
      await syncListingsForSku(ctx, skuId);
    }

    return orderId;
  },
});

export const ship = mutation({
  args: { orderId: v.id("fulfillmentOrders") },
  handler: async (ctx, args) => {
    await requireStaff(ctx);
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
      const level = await ctx.db
        .query("inventoryLevels")
        .withIndex("by_sku_location", (q) =>
          q.eq("skuId", line.skuId).eq("locationId", location._id),
        )
        .unique();
      if (!level) throw new Error("Missing inventory level for a shipped line.");
      const next = applyMovement(level, "ship", line.quantity);
      if (next.error) throw new Error(next.error);
      await ctx.db.patch(level._id, next.level);
      await ctx.db.insert("inventoryMovements", {
        skuId: line.skuId,
        locationId: location._id,
        type: "ship",
        quantity: line.quantity,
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
    await requireStaff(ctx);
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
      const level = await ctx.db
        .query("inventoryLevels")
        .withIndex("by_sku_location", (q) =>
          q.eq("skuId", line.skuId).eq("locationId", location._id),
        )
        .unique();
      if (!level) continue;
      const next = applyMovement(level, "release", line.quantity);
      if (next.error) throw new Error(next.error);
      await ctx.db.patch(level._id, next.level);
      await ctx.db.insert("inventoryMovements", {
        skuId: line.skuId,
        locationId: location._id,
        type: "release",
        quantity: line.quantity,
        fulfillmentOrderId: order._id,
      });
      touched.add(line.skuId);
    }

    for (const skuId of touched) {
      await syncListingsForSku(ctx, skuId);
    }

    await ctx.db.patch(order._id, { status: "cancelled" });
  },
});
