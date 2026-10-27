import { v } from "convex/values";

import { api } from "./_generated/api";
import type { Id } from "./_generated/dataModel";
import type { MutationCtx } from "./_generated/server";
import { internalMutation, internalQuery, mutation } from "./_generated/server";
import { shipstationSyncStatus } from "./schema";

const pushLine = v.object({
  sku: v.string(),
  title: v.string(),
  quantity: v.number(),
  wholesaleUnitPrice: v.number(),
  sellUnitPrice: v.optional(v.number()),
  procureQty: v.number(),
  weightOz: v.optional(v.number()),
});

const pushOrder = v.object({
  externalOrderId: v.string(),
  createdAt: v.number(),
  shipToName: v.string(),
  shipToAddress1: v.string(),
  shipToAddress2: v.optional(v.string()),
  shipToCity: v.string(),
  shipToState: v.string(),
  shipToPostcode: v.string(),
  shipToCountry: v.string(),
  lines: v.array(pushLine),
});

const incomingShipment = v.object({
  shipstationShipmentId: v.optional(v.string()),
  orderKey: v.optional(v.string()),
  orderNumber: v.optional(v.string()),
  carrierCode: v.optional(v.string()),
  trackingNumber: v.optional(v.string()),
  shipDate: v.optional(v.string()),
  voided: v.optional(v.boolean()),
});

type IncomingShipment = {
  shipstationShipmentId?: string;
  orderKey?: string;
  orderNumber?: string;
  carrierCode?: string;
  trackingNumber?: string;
  shipDate?: string;
  voided?: boolean;
};

function trimmed(value: string | undefined): string | undefined {
  const next = value?.trim();
  return next ? next : undefined;
}

export const loadForPush = internalQuery({
  args: { orderId: v.id("fulfillmentOrders") },
  returns: v.union(pushOrder, v.null()),
  handler: async (ctx, args) => {
    const order = await ctx.db.get(args.orderId);
    if (!order) {
      return null;
    }

    const lines = await ctx.db
      .query("fulfillmentLines")
      .withIndex("by_order", (q) => q.eq("orderId", order._id))
      .collect();
    const detailed = [];
    for (const line of lines) {
      const sku = await ctx.db.get(line.skuId);
      detailed.push({
        sku: sku?.sku ?? "unknown",
        title: sku?.title ?? "Unknown SKU",
        quantity: line.quantity,
        wholesaleUnitPrice: line.wholesaleUnitPrice,
        ...(line.sellUnitPrice !== undefined ? { sellUnitPrice: line.sellUnitPrice } : {}),
        procureQty: line.procureQty ?? 0,
        ...(sku?.weightOz !== undefined ? { weightOz: sku.weightOz } : {}),
      });
    }

    return {
      externalOrderId: order.externalOrderId,
      createdAt: order._creationTime,
      shipToName: order.shipToName,
      shipToAddress1: order.shipToAddress1,
      ...(order.shipToAddress2 ? { shipToAddress2: order.shipToAddress2 } : {}),
      shipToCity: order.shipToCity,
      shipToState: order.shipToState,
      shipToPostcode: order.shipToPostcode,
      shipToCountry: order.shipToCountry,
      lines: detailed,
    };
  },
});

export const setSyncStatus = internalMutation({
  args: {
    orderId: v.id("fulfillmentOrders"),
    shipstationSync: shipstationSyncStatus,
    shipstationOrderId: v.optional(v.string()),
  },
  returns: v.null(),
  handler: async (ctx, args) => {
    const order = await ctx.db.get(args.orderId);
    if (!order) {
      return null;
    }

    await ctx.db.patch(args.orderId, {
      shipstationSync: args.shipstationSync,
      ...(args.shipstationOrderId !== undefined
        ? { shipstationOrderId: args.shipstationOrderId }
        : {}),
    });
    return null;
  },
});

async function findFulfillmentOrder(ctx: MutationCtx, shipment: IncomingShipment) {
  const orderKey = trimmed(shipment.orderKey);
  if (orderKey) {
    const byKey = await ctx.db
      .query("fulfillmentOrders")
      .withIndex("by_shipstation_order_key", (q) =>
        q.eq("shipstationOrderKey", orderKey),
      )
      .first();
    if (byKey) {
      return byKey;
    }
  }

  const orderNumber = trimmed(shipment.orderNumber);
  if (!orderNumber) {
    return null;
  }

  return await ctx.db
    .query("fulfillmentOrders")
    .filter((q) => q.eq(q.field("externalOrderId"), orderNumber))
    .first();
}

async function findExistingShipment(
  ctx: MutationCtx,
  orderId: Id<"fulfillmentOrders">,
  shipment: IncomingShipment,
) {
  if (shipment.shipstationShipmentId !== undefined) {
    return await ctx.db
      .query("shipments")
      .withIndex("by_shipstation_shipment", (q) =>
        q.eq("shipstationShipmentId", shipment.shipstationShipmentId),
      )
      .first();
  }

  const trackingNumber = trimmed(shipment.trackingNumber);
  if (!trackingNumber) {
    return null;
  }

  const rows = await ctx.db
    .query("shipments")
    .withIndex("by_order", (q) => q.eq("orderId", orderId))
    .collect();
  return rows.find((row) => row.trackingNumber === trackingNumber) ?? null;
}

function shipmentFields(orderId: Id<"fulfillmentOrders">, shipment: IncomingShipment) {
  const carrierCode = trimmed(shipment.carrierCode);
  const trackingNumber = trimmed(shipment.trackingNumber);
  const shipDate = trimmed(shipment.shipDate);
  return {
    orderId,
    ...(shipment.shipstationShipmentId !== undefined
      ? { shipstationShipmentId: shipment.shipstationShipmentId }
      : {}),
    ...(carrierCode ? { carrierCode } : {}),
    ...(trackingNumber ? { trackingNumber } : {}),
    ...(shipDate ? { shipDate } : {}),
    voided: shipment.voided === true,
  };
}

export const recordShipments = mutation({
  args: { shipments: v.array(incomingShipment) },
  returns: v.object({
    applied: v.number(),
    shipped: v.number(),
  }),
  handler: async (ctx, args) => {
    const matched = [];
    for (const shipment of args.shipments) {
      const order = await findFulfillmentOrder(ctx, shipment);
      if (!order) {
        throw new Error(
          `No fulfillment order matches ShipStation orderKey "${shipment.orderKey ?? ""}" orderNumber "${shipment.orderNumber ?? ""}".`,
        );
      }
      matched.push({ order, shipment });
    }

    const shipOrderIds: Id<"fulfillmentOrders">[] = [];
    const seen = new Set<string>();
    for (const { order, shipment } of matched) {
      const fields = shipmentFields(order._id, shipment);
      const existing = await findExistingShipment(ctx, order._id, shipment);
      if (existing) {
        await ctx.db.patch(existing._id, fields);
      } else {
        await ctx.db.insert("shipments", fields);
      }

      const trackingNumber = trimmed(shipment.trackingNumber);
      if (shipment.voided !== true && trackingNumber && !seen.has(order._id)) {
        seen.add(order._id);
        shipOrderIds.push(order._id);
      }
    }

    for (const orderId of shipOrderIds) {
      await ctx.runMutation(api.fulfillment.ship, { orderId });
    }

    return { applied: matched.length, shipped: shipOrderIds.length };
  },
});
