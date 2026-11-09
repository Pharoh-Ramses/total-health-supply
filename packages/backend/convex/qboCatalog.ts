import { v } from "convex/values";

import type { Id } from "./_generated/dataModel";
import { internalQuery } from "./_generated/server";
import { READ_CATALOG_PAGE_SIZE, levelRowV, skuRowV, type LevelRow } from "./lib/qbo/protocol";

const MAXIMUM_BYTES_READ = 4 * 1024 * 1024;
const pageArgs = { after: v.union(v.string(), v.null()), numItems: v.number() };
const nextV = v.union(v.string(), v.null());
const splitV = v.object({ kind: v.literal("split") });

function options(args: { after: string | null; numItems: number }) {
  return {
    cursor: args.after,
    numItems: Math.max(1, Math.min(READ_CATALOG_PAGE_SIZE, Math.floor(args.numItems))),
    maximumBytesRead: MAXIMUM_BYTES_READ,
  };
}

export const levelPage = internalQuery({
  args: pageArgs,
  returns: v.union(v.object({ kind: v.literal("page"), rows: v.array(levelRowV), next: nextV }), splitV),
  handler: async (ctx, args) => {
    const result = await ctx.db.query("inventoryLevels").paginate(options(args));
    if (result.pageStatus === "SplitRequired") return { kind: "split" as const };
    const locations = new Map<Id<"locations">, LevelRow["location"]>();
    const rows: LevelRow[] = [];
    for (const level of result.page) {
      let location = locations.get(level.locationId);
      if (location === undefined) {
        const doc = await ctx.db.get(level.locationId);
        location = doc === null ? "missing" : doc.kind === "qbo" ? "qbo" : "counted";
        locations.set(level.locationId, location);
      }
      rows.push({ skuId: level.skuId, location, onHand: level.onHand });
    }
    return { kind: "page" as const, rows, next: result.isDone ? null : result.continueCursor };
  },
});

export const skuPage = internalQuery({
  args: pageArgs,
  returns: v.union(v.object({ kind: v.literal("page"), rows: v.array(skuRowV), next: nextV }), splitV),
  handler: async (ctx, args) => {
    const result = await ctx.db.query("skus").paginate(options(args));
    if (result.pageStatus === "SplitRequired") return { kind: "split" as const };
    return {
      kind: "page" as const,
      rows: result.page.map((sku) => ({
        id: sku._id,
        sku: sku.sku,
        title: sku.title,
        status: sku.status,
        qboItemId: sku.qboItemId ?? null,
      })),
      next: result.isDone ? null : result.continueCursor,
    };
  },
});
