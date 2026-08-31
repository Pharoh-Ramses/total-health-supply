import { v } from "convex/values";

import type { MutationCtx } from "./_generated/server";
import { mutation, query } from "./_generated/server";
import { applyMovement, availableQuantity } from "./lib/domain";
import { syncListingsForSku } from "./lib/listings";
import { requireStaff } from "./lib/staff";

async function defaultLocation(ctx: MutationCtx) {
  const main = await ctx.db
    .query("locations")
    .withIndex("by_code", (q) => q.eq("code", "MAIN"))
    .unique();
  if (main) return main._id;
  const all = await ctx.db.query("locations").collect();
  const fallback = all.find((row) => row.isDefault) ?? all[0];
  if (!fallback) {
    throw new Error("No inventory location exists. Seed the warehouse first.");
  }
  return fallback._id;
}

export const listLevels = query({
  args: {
    limit: v.optional(v.number()),
  },
  handler: async (ctx, args) => {
    await requireStaff(ctx);
    const limit = Math.min(Math.max(args.limit ?? 100, 1), 200);
    const levels = await ctx.db.query("inventoryLevels").take(limit);

    const rows = [];
    for (const level of levels) {
      const sku = await ctx.db.get(level.skuId);
      const location = await ctx.db.get(level.locationId);
      rows.push({
        ...level,
        available: availableQuantity(level),
        sku: sku?.sku ?? "unknown",
        title: sku?.title ?? "Unknown SKU",
        distributionClass: sku?.distributionClass ?? "unclassified",
        locationCode: location?.code ?? "unknown",
        locationName: location?.name ?? "Unknown location",
      });
    }

    return rows.sort((a, b) => a.sku.localeCompare(b.sku));
  },
});

export const availabilityForSku = query({
  args: { sku: v.string() },
  handler: async (ctx, args) => {
    await requireStaff(ctx);
    const sku = await ctx.db
      .query("skus")
      .withIndex("by_sku", (q) => q.eq("sku", args.sku))
      .unique();
    if (!sku) return null;

    const levels = await ctx.db
      .query("inventoryLevels")
      .withIndex("by_sku", (q) => q.eq("skuId", sku._id))
      .collect();

    const onHand = levels.reduce((sum, level) => sum + level.onHand, 0);
    const reserved = levels.reduce((sum, level) => sum + level.reserved, 0);
    return {
      sku: sku.sku,
      onHand,
      reserved,
      available: availableQuantity({ onHand, reserved }),
    };
  },
});

export const receive = mutation({
  args: {
    sku: v.string(),
    quantity: v.number(),
    note: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    await requireStaff(ctx);
    const sku = await ctx.db
      .query("skus")
      .withIndex("by_sku", (q) => q.eq("sku", args.sku.trim()))
      .unique();
    if (!sku) throw new Error(`Unknown SKU ${args.sku}`);

    const locationId = await defaultLocation(ctx);
    const existing = await ctx.db
      .query("inventoryLevels")
      .withIndex("by_sku_location", (q) =>
        q.eq("skuId", sku._id).eq("locationId", locationId),
      )
      .unique();

    const current = existing ?? { onHand: 0, reserved: 0 };
    const next = applyMovement(current, "receive", args.quantity);
    if (next.error) throw new Error(next.error);

    const levelId = existing
      ? (await ctx.db.patch(existing._id, next.level), existing._id)
      : await ctx.db.insert("inventoryLevels", {
          skuId: sku._id,
          locationId,
          ...next.level,
        });

    await ctx.db.insert("inventoryMovements", {
      skuId: sku._id,
      locationId,
      type: "receive",
      quantity: args.quantity,
      note: args.note,
    });

    await syncListingsForSku(ctx, sku._id);

    return { levelId, ...next.level, available: availableQuantity(next.level) };
  },
});

export const adjust = mutation({
  args: {
    sku: v.string(),
    onHand: v.number(),
    note: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    await requireStaff(ctx);
    const sku = await ctx.db
      .query("skus")
      .withIndex("by_sku", (q) => q.eq("sku", args.sku.trim()))
      .unique();
    if (!sku) throw new Error(`Unknown SKU ${args.sku}`);

    const locationId = await defaultLocation(ctx);
    const existing = await ctx.db
      .query("inventoryLevels")
      .withIndex("by_sku_location", (q) =>
        q.eq("skuId", sku._id).eq("locationId", locationId),
      )
      .unique();

    const current = existing ?? { onHand: 0, reserved: 0 };
    const next = applyMovement(current, "adjust", args.onHand);
    if (next.error) throw new Error(next.error);

    if (existing) {
      await ctx.db.patch(existing._id, next.level);
    } else {
      await ctx.db.insert("inventoryLevels", {
        skuId: sku._id,
        locationId,
        ...next.level,
      });
    }

    await ctx.db.insert("inventoryMovements", {
      skuId: sku._id,
      locationId,
      type: "adjust",
      quantity: args.onHand,
      note: args.note,
    });

    await syncListingsForSku(ctx, sku._id);

    return { ...next.level, available: availableQuantity(next.level) };
  },
});
