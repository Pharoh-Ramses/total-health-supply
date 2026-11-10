import { v, type Infer } from "convex/values";

import { internal } from "./_generated/api";
import type { Id } from "./_generated/dataModel";
import { internalAction, internalMutation, type ActionCtx } from "./_generated/server";
import { buildCatalog, compareInventory, matchKey } from "./lib/qbo/comparison";
import { READ_CATALOG_PAGE_SIZE, qboEnvironmentV, type LevelRow, type QboItem, type SkuRow } from "./lib/qbo/protocol";
import { levelAt, mainLocationId, moveStock } from "./lib/stock";

const APPLY_BATCH = 100;

type Page<Row> = { kind: "page"; rows: Row[]; next: string | null } | { kind: "split" };
type Applied = { set: number; withStock: number; units: number; linked: number; alreadyCounted: number };
type Skipped = { skuTextDiffers: number; linkedElsewhere: number; unknownLocation: number; negative: number; fractional: number };
type RunResult = {
  dryRun: boolean;
  readFinishedAt: string;
  company: string | null;
  eligible: number;
  eligibleWithStock: number;
  eligibleUnits: number;
  skipped: Skipped;
  applied: Applied | null;
};

const lineV = v.object({
  skuId: v.id("skus"),
  key: v.string(),
  itemId: v.string(),
  itemName: v.string(),
  onHand: v.number(),
});
type Line = Infer<typeof lineV>;

/**
 * Sets the first actual on-hand of each SKU that has no warehouse stock record
 * from the saved QuickBooks read, and links the SKU to its QuickBooks item.
 * Only one WMS SKU and one tracked QuickBooks item may share the SKU text, and
 * the SKU text must be identical. It records counts without queueing a
 * QuickBooks update, because the quantity came from QuickBooks. A SKU that
 * already has a stock record is never changed, so running it again only fills
 * SKUs matched since.
 */
export const run = internalAction({
  args: { dryRun: v.boolean(), orgId: v.optional(v.string()) },
  handler: async (ctx, args): Promise<RunResult> => {
    const org = await companyFor(ctx, args.orgId);
    const save = await ctx.runQuery(internal.qboSaved.current, {
      orgId: org.orgId,
      environment: org.environment,
      realmId: org.realmId,
    });
    if (save === null || save.finishedAt === null) throw new Error("No saved QuickBooks read yet. Read QuickBooks first.");

    const items: QboItem[] = [];
    for (let page = 0; page < save.pageCount; page += 1) {
      items.push(...(await ctx.runQuery(internal.qboSaved.page, { saveId: save.saveId, page })));
    }
    if (items.length !== save.itemCount) {
      throw new Error(`The saved QuickBooks read changed while it was loaded (${items.length} of ${save.itemCount} items). Run again.`);
    }

    const skus: SkuRow[] = [];
    for (let after: string | null = null; ; ) {
      const result: Page<SkuRow> = await ctx.runQuery(internal.qboCatalog.skuPage, { after, numItems: READ_CATALOG_PAGE_SIZE });
      if (result.kind === "split") throw new Error("A page of WMS SKUs was too large to read.");
      skus.push(...result.rows);
      if (result.next === null) break;
      after = result.next;
    }
    const levels: LevelRow[] = [];
    for (let after: string | null = null; ; ) {
      const result: Page<LevelRow> = await ctx.runQuery(internal.qboCatalog.levelPage, { after, numItems: READ_CATALOG_PAGE_SIZE });
      if (result.kind === "split") throw new Error("A page of WMS stock rows was too large to read.");
      levels.push(...result.rows);
      if (result.next === null) break;
      after = result.next;
    }

    const idsByKey = new Map<string, string[]>();
    for (const sku of skus) {
      const key = matchKey(sku.sku);
      idsByKey.set(key, [...(idsByKey.get(key) ?? []), sku.id]);
    }

    const { rows } = compareInventory(buildCatalog(skus, levels).skus, items);
    const counts: Skipped = { skuTextDiffers: 0, linkedElsewhere: 0, unknownLocation: 0, negative: 0, fractional: 0 };
    const lines: Line[] = [];
    for (const row of rows) {
      if (row.kind !== "unmeasured" || row.missing !== "wms") continue;
      const quantity = row.qbo.qtyOnHand;
      if (quantity === null) continue;
      if (row.skuTextDiffers) counts.skuTextDiffers += 1;
      else if (row.wms.legacyId.kind !== "unset" && row.wms.legacyId.kind !== "agrees") counts.linkedElsewhere += 1;
      else if (row.wms.stock.kind === "unknown_location") counts.unknownLocation += 1;
      else if (quantity < 0) counts.negative += 1;
      else if (!Number.isSafeInteger(quantity)) counts.fractional += 1;
      else {
        const ids = idsByKey.get(row.key) ?? [];
        if (ids.length !== 1) throw new Error(`SKU ${row.wms.sku} matched ${ids.length} WMS records.`);
        lines.push({
          skuId: ids[0] as Id<"skus">,
          key: row.key,
          itemId: row.qbo.id,
          itemName: row.qbo.fullName,
          onHand: quantity,
        });
      }
    }

    const applied: Applied = { set: 0, withStock: 0, units: 0, linked: 0, alreadyCounted: 0 };
    if (!args.dryRun) {
      for (let start = 0; start < lines.length; start += APPLY_BATCH) {
        const result: Applied = await ctx.runMutation(internal.openingStock.apply, {
          company: { orgId: org.orgId, environment: org.environment, realmId: org.realmId },
          readFinishedAt: save.finishedAt,
          lines: lines.slice(start, start + APPLY_BATCH),
        });
        for (const key of Object.keys(applied) as Array<keyof typeof applied>) applied[key] += result[key];
      }
    }
    return {
      dryRun: args.dryRun,
      readFinishedAt: new Date(save.finishedAt).toISOString(),
      company: org.companyName,
      eligible: lines.length,
      eligibleWithStock: lines.filter((line) => line.onHand > 0).length,
      eligibleUnits: lines.reduce((sum, line) => sum + line.onHand, 0),
      skipped: counts,
      applied: args.dryRun ? null : applied,
    };
  },
});

/** The named org's connection, or the only connection when none is named. */
async function companyFor(ctx: ActionCtx, orgId: string | undefined) {
  if (orgId === undefined) {
    const org = await ctx.runQuery(internal.qboConnection.connectedOrg, {});
    if (org.kind === "one") return org;
    throw new Error(
      org.kind === "none" ? "No QuickBooks company is connected." : "More than one org has a QuickBooks connection. Name the org to use.",
    );
  }
  const connection = await ctx.runQuery(internal.qboConnection.snapshot, { orgId });
  if (connection === null) throw new Error(`Org ${orgId} has no QuickBooks connection.`);
  return {
    orgId,
    environment: connection.environment,
    realmId: connection.realmId,
    companyName: connection.company?.name ?? null,
  };
}

export const apply = internalMutation({
  args: {
    company: v.object({ orgId: v.string(), environment: qboEnvironmentV, realmId: v.string() }),
    readFinishedAt: v.number(),
    lines: v.array(lineV),
  },
  handler: async (ctx, args) => {
    const locationId = await mainLocationId(ctx);
    const read = new Date(args.readFinishedAt).toISOString().slice(0, 16).replace("T", " ");
    const result: Applied = { set: 0, withStock: 0, units: 0, linked: 0, alreadyCounted: 0 };
    for (const line of args.lines) {
      const sku = await ctx.db.get(line.skuId);
      const savedItem = sku?.qboItemId?.trim() || null;
      if (
        sku === null ||
        matchKey(sku.sku) !== line.key ||
        (savedItem !== null && savedItem !== line.itemId) ||
        (await levelAt(ctx, sku._id, locationId)) !== null
      ) {
        result.alreadyCounted += 1;
        continue;
      }
      await moveStock(ctx, {
        skuId: sku._id,
        effect: { kind: "count", onHand: line.onHand },
        cause: { note: `Opening on-hand from QuickBooks item ${line.itemName} (ID ${line.itemId}), read ${read} UTC.` },
      });
      const company = sku.qboItemCompany;
      const sameCompany =
        company?.orgId === args.company.orgId &&
        company.realmId === args.company.realmId &&
        company.environment === args.company.environment;
      if (savedItem === null || !sameCompany) {
        await ctx.db.patch(sku._id, { qboItemId: line.itemId, qboItemCompany: args.company });
        result.linked += 1;
      }
      result.set += 1;
      if (line.onHand > 0) result.withStock += 1;
      result.units += line.onHand;
    }
    return result;
  },
});
