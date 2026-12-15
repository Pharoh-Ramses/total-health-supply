import { paginationOptsValidator, type OrderedQuery } from "convex/server";
import { v, type Infer } from "convex/values";

import type { DataModel, Doc, Id } from "./_generated/dataModel";
import { internalMutation, type QueryCtx } from "./_generated/server";
import { staffQuery } from "./lib/access";
import { digestCanonical } from "./intakePayload";
import { actorV, refuse, requireNote } from "./lib/command";
import { allocateReceived, type Allocation } from "./lib/orderFlow";
import { enqueueStockJob } from "./lib/qboJobs";
import { productViewV, searchByV, skuPage } from "./lib/skuSearch";
import {
  available,
  levelAt,
  mainLevel,
  mainLocationId,
  moveStock,
  type Level,
} from "./lib/stock";

export const RECEIPT_LINE_LIMIT = 200;
const REFERENCE_MAX = 80;

const receiptLineV = v.object({
  sku: v.string(),
  quantity: v.number(),
  unitCost: v.optional(v.number()),
});

type ReceiptLineInput = { sku: string; quantity: number; unitCost?: number };

function canonicalReceipt(input: {
  reference: string;
  supplier: string;
  note: string;
  lines: ReceiptLineInput[];
}): string {
  const lines = input.lines
    .map((line) => ({
      sku: line.sku.trim(),
      quantity: line.quantity,
      unitCost: line.unitCost ?? null,
    }))
    .sort(
      (a, b) =>
        a.sku.localeCompare(b.sku) ||
        a.quantity - b.quantity ||
        (a.unitCost ?? -1) - (b.unitCost ?? -1),
    );
  return JSON.stringify({
    reference: input.reference,
    supplier: input.supplier,
    note: input.note,
    lines,
  });
}

async function describeAllocations(ctx: QueryCtx, allocations: Allocation[]) {
  return await Promise.all(
    allocations.map(async (allocation) => {
      const [order, sku] = await Promise.all([
        ctx.db.get(allocation.orderId),
        ctx.db.get(allocation.skuId),
      ]);
      return {
        ...allocation,
        externalOrderId: order?.externalOrderId ?? "unknown",
        sku: sku?.sku ?? "unknown",
      };
    }),
  );
}

/**
 * Posts a delivery atomically. The reference is the idempotency key: the same
 * reference with the same contents returns the first result, and different
 * contents under a used reference conflict without writing.
 */
export const postReceipt = internalMutation({
  args: {
    actor: actorV,
    reference: v.string(),
    supplier: v.optional(v.string()),
    note: v.optional(v.string()),
    lines: v.array(receiptLineV),
  },
  handler: async (ctx, args) => {
    const reference = args.reference.trim();
    if (reference === "" || reference.length > REFERENCE_MAX)
      refuse(
        "invalid_reference",
        `A delivery reference of 1 to ${REFERENCE_MAX} characters is required.`,
      );
    if (args.lines.length === 0) refuse("no_lines", "Add at least one line.");
    if (args.lines.length > RECEIPT_LINE_LIMIT)
      refuse(
        "too_many_lines",
        `A delivery can have at most ${RECEIPT_LINE_LIMIT} lines.`,
      );
    const supplier = args.supplier?.trim() ?? "";
    const note = args.note?.trim() ?? "";
    const digest = await digestCanonical(
      canonicalReceipt({ reference, supplier, note, lines: args.lines }),
    );
    const existing = await ctx.db
      .query("receipts")
      .withIndex("by_reference", (q) => q.eq("reference", reference))
      .unique();
    if (existing) {
      if (existing.digest !== digest)
        return { kind: "conflict" as const, receiptId: existing._id };
      return {
        kind: "replayed" as const,
        receiptId: existing._id,
        units: existing.units,
        allocations: await describeAllocations(ctx, existing.allocations),
      };
    }

    const problems: string[] = [];
    const resolved: Array<{
      sku: Doc<"skus">;
      quantity: number;
      unitCost?: number;
    }> = [];
    for (const [index, line] of args.lines.entries()) {
      const row = `Line ${index + 1}`;
      if (!Number.isSafeInteger(line.quantity) || line.quantity <= 0)
        problems.push(`${row}: quantity must be a whole number above zero.`);
      if (
        line.unitCost !== undefined &&
        !(Number.isFinite(line.unitCost) && line.unitCost >= 0)
      )
        problems.push(`${row}: cost must be zero or more.`);
      const sku = await ctx.db
        .query("skus")
        .withIndex("by_sku", (q) => q.eq("sku", line.sku.trim()))
        .unique();
      if (!sku) problems.push(`${row}: no product has SKU ${line.sku}.`);
      else
        resolved.push({
          sku,
          quantity: line.quantity,
          unitCost: line.unitCost,
        });
    }
    if (problems.length > 0)
      refuse("invalid_lines", problems.slice(0, 20).join(" "));

    const units = resolved.reduce((sum, line) => sum + line.quantity, 0);
    if (!Number.isSafeInteger(units))
      refuse("invalid_quantity", "The delivery total is too large.");
    const receiptId = await ctx.db.insert("receipts", {
      reference,
      digest,
      ...(supplier ? { supplier } : {}),
      ...(note ? { note } : {}),
      postedBy: args.actor.userId,
      postedAt: Date.now(),
      lineCount: resolved.length,
      units,
      allocations: [],
    });
    const perSku = new Map<Id<"skus">, number>();
    for (const line of resolved) {
      await ctx.db.insert("receiptLines", {
        receiptId,
        skuId: line.sku._id,
        quantity: line.quantity,
        ...(line.unitCost !== undefined ? { unitCost: line.unitCost } : {}),
      });
      await moveStock(ctx, {
        skuId: line.sku._id,
        effect: { kind: "receive", quantity: line.quantity },
        cause: {
          receiptId,
          actorId: args.actor.userId,
          note: `Delivery ${reference}`,
        },
      });
      perSku.set(line.sku._id, (perSku.get(line.sku._id) ?? 0) + line.quantity);
    }
    const allocations: Allocation[] = [];
    for (const [skuId, received] of perSku) {
      allocations.push(
        ...(await allocateReceived(ctx, {
          skuId,
          units: received,
          receiptId,
          actorId: args.actor.userId,
        })),
      );
    }
    await ctx.db.patch(receiptId, { allocations });
    await enqueueStockJob(ctx, {
      source: { kind: "receipt", receiptId },
      note: `THS WMS delivery ${reference}${supplier ? ` from ${supplier}` : ""}`,
      lines: [...perSku].map(([skuId, qtyDiff]) => ({ skuId, qtyDiff })),
    });
    return {
      kind: "posted" as const,
      receiptId,
      units,
      allocations: await describeAllocations(ctx, allocations),
    };
  },
});

async function receiptQuantities(ctx: QueryCtx, receiptId: Id<"receipts">) {
  const lines = await ctx.db
    .query("receiptLines")
    .withIndex("by_receipt", (q) => q.eq("receiptId", receiptId))
    .collect();
  const adjustments = await ctx.db
    .query("inventoryMovements")
    .withIndex("by_receipt_type", (q) =>
      q.eq("receiptId", receiptId).eq("type", "adjust"),
    )
    .collect();
  const net = new Map<Id<"skus">, number>();
  for (const line of lines)
    net.set(line.skuId, (net.get(line.skuId) ?? 0) + line.quantity);
  for (const movement of adjustments) {
    const received = net.get(movement.skuId);
    if (received !== undefined)
      net.set(movement.skuId, received + (movement.delta ?? movement.quantity));
  }
  return { lines, adjustments, net };
}

/** A miscounted delivery line. Separate from posting so the receipt stays as recorded. */
export const correctReceipt = internalMutation({
  args: {
    actor: actorV,
    correctionId: v.string(),
    receiptId: v.id("receipts"),
    skuId: v.id("skus"),
    delta: v.number(),
    reason: v.string(),
  },
  handler: async (ctx, args) => {
    const receipt = await ctx.db.get(args.receiptId);
    if (!receipt) refuse("not_found", "Delivery not found.");
    const reason = requireNote(args.reason, "Correcting a delivery");
    const operationId = args.correctionId.trim();
    if (!operationId || operationId.length > 100)
      refuse(
        "invalid_reference",
        "Enter a unique correction reference of up to 100 characters.",
      );
    const digest = await digestCanonical(
      JSON.stringify({
        receiptId: args.receiptId,
        skuId: args.skuId,
        delta: args.delta,
        reason,
      }),
    );
    const existing = await ctx.db
      .query("receiptCorrections")
      .withIndex("by_operation", (q) => q.eq("operationId", operationId))
      .unique();
    if (existing) {
      if (existing.digest !== digest)
        refuse(
          "correction_conflict",
          "This correction reference already has different contents. Check movement history before creating a new correction.",
        );
      return {
        kind: "corrected" as const,
        before: existing.before,
        after: existing.after,
        allocations: await describeAllocations(ctx, existing.allocations),
      };
    }
    const { net } = await receiptQuantities(ctx, receipt._id);
    const received = net.get(args.skuId);
    if (received === undefined)
      refuse("not_on_receipt", "That product is not on this delivery.");
    if (args.delta < 0 && received + args.delta < 0)
      refuse(
        "exceeds_receipt",
        "This change would take the product below zero on this receipt. Check prior corrections.",
      );
    if (!Number.isSafeInteger(received + args.delta))
      refuse(
        "invalid_quantity",
        "Check the quantity. The corrected total must be a whole number within range.",
      );
    const moved = await moveStock(ctx, {
      skuId: args.skuId,
      effect: { kind: "correct", delta: args.delta },
      cause: {
        receiptId: receipt._id,
        correctionReference: operationId,
        actorId: args.actor.userId,
        note: `Correction to ${receipt.reference}: ${reason}`,
      },
    });
    const allocations =
      args.delta > 0
        ? await allocateReceived(ctx, {
            skuId: args.skuId,
            units: args.delta,
            receiptId: receipt._id,
            actorId: args.actor.userId,
          })
        : [];
    await enqueueStockJob(ctx, {
      source: { kind: "manual", movementId: moved.movementId },
      note: `THS WMS correction to delivery ${receipt.reference}: ${reason}`,
      lines: [{ skuId: args.skuId, qtyDiff: args.delta }],
    });
    await ctx.db.insert("receiptCorrections", {
      operationId,
      digest,
      receiptId: receipt._id,
      actorId: args.actor.userId,
      at: Date.now(),
      before: moved.before,
      after: moved.after,
      allocations,
    });
    return {
      kind: "corrected" as const,
      before: moved.before,
      after: moved.after,
      allocations: await describeAllocations(ctx, allocations),
    };
  },
});

/** A physical count. It can reach zero, never below what orders have reserved. */
export const setCount = internalMutation({
  args: {
    actor: actorV,
    skuId: v.id("skus"),
    expectedMovementId: v.union(v.id("inventoryMovements"), v.null()),
    onHand: v.number(),
    reason: v.string(),
  },
  handler: async (ctx, args) => {
    const reason = requireNote(args.reason, "A count correction");
    if (!(await ctx.db.get(args.skuId)))
      refuse("not_found", "This product no longer exists.");
    const level = await levelAt(ctx, args.skuId, await mainLocationId(ctx));
    if ((level?.lastPhysicalMovementId ?? null) !== args.expectedMovementId)
      refuse(
        "stale_count",
        "Stock changed. Check stock history and recount before recording a new total.",
      );
    const moved = await moveStock(ctx, {
      skuId: args.skuId,
      effect: { kind: "count", onHand: args.onHand },
      cause: { actorId: args.actor.userId, note: reason },
    });
    const delta = moved.after.onHand - moved.before.onHand;
    if (delta !== 0) {
      await enqueueStockJob(ctx, {
        source: { kind: "manual", movementId: moved.movementId },
        note: `THS WMS count: ${reason}`,
        lines: [{ skuId: args.skuId, qtyDiff: delta }],
      });
    }
    return { kind: "set" as const, before: moved.before, after: moved.after };
  },
});

function stockRowOf(sku: Doc<"skus">, level: Level) {
  return {
    skuId: sku._id,
    sku: sku.sku,
    title: sku.title,
    status: sku.status,
    onHand: level.onHand,
    reserved: level.reserved,
    available: available(level),
    lowStockThreshold: sku.lowStockThreshold ?? null,
    low:
      sku.lowStockThreshold !== undefined &&
      available(level) <= sku.lowStockThreshold,
    legacyQbOnHand: sku.qbOnHand ?? null,
  };
}

async function stockRow(ctx: QueryCtx, sku: Doc<"skus">) {
  return stockRowOf(sku, await mainLevel(ctx, sku._id));
}

async function levelRows(ctx: QueryCtx, levels: Doc<"inventoryLevels">[]) {
  const rows = await Promise.all(
    levels.map(async (level) => {
      const sku = await ctx.db.get(level.skuId);
      return sku ? stockRowOf(sku, level) : null;
    }),
  );
  return rows.filter((row) => row !== null);
}

export const inventoryPage = staffQuery({
  args: {
    view: v.optional(productViewV),
    search: v.optional(v.string()),
    searchBy: v.optional(searchByV),
    paginationOpts: paginationOptsValidator,
  },
  handler: async (ctx, args) => {
    const page = await skuPage(ctx, {
      view: args.view ?? "active",
      search: args.search,
      searchBy: args.searchBy,
      paginationOpts: args.paginationOpts,
    });
    return {
      ...page,
      page: await Promise.all(page.page.map((sku) => stockRow(ctx, sku))),
    };
  },
});

export const stockViewV = v.union(
  v.literal("in_stock"),
  v.literal("reserved"),
  v.literal("low"),
  v.literal("out"),
);
type StockView = Infer<typeof stockViewV>;
type Levels = OrderedQuery<DataModel["inventoryLevels"]>;

/**
 * Each view is one index range over warehouse levels, in the order an operator
 * reads it. A level row is the stock record, so "out" is every product that
 * has one with nothing on hand.
 */
const STOCK_VIEWS: Record<
  StockView,
  (ctx: QueryCtx, main: Id<"locations">) => Levels
> = {
  in_stock: (ctx, main) =>
    ctx.db
      .query("inventoryLevels")
      .withIndex("by_location_onHand", (q) =>
        q.eq("locationId", main).gt("onHand", 0),
      )
      .order("desc"),
  reserved: (ctx, main) =>
    ctx.db
      .query("inventoryLevels")
      .withIndex("by_location_reserved", (q) =>
        q.eq("locationId", main).gt("reserved", 0),
      )
      .order("desc"),
  low: (ctx) =>
    ctx.db
      .query("inventoryLevels")
      .withIndex("by_low", (q) => q.eq("low", true)),
  out: (ctx, main) =>
    ctx.db
      .query("inventoryLevels")
      .withIndex("by_location_onHand", (q) =>
        q.eq("locationId", main).lte("onHand", 0),
      )
      .order("desc"),
};

/**
 * Search and the summary read a whole view, so each stops at this many levels.
 * Past it, search covers only the first rows in view order and the summary
 * reports a floor. Stored counters would replace the summary read then.
 */
export const VIEW_SCAN_LIMIT = 2000;

export const stockPage = staffQuery({
  args: { view: stockViewV, paginationOpts: paginationOptsValidator },
  handler: async (ctx, args) => {
    const levels = STOCK_VIEWS[args.view](ctx, await mainLocationId(ctx));
    const page = await levels.paginate(args.paginationOpts);
    return { ...page, page: await levelRows(ctx, page.page) };
  },
});

/** Every word must appear in the product name or SKU, in any case. */
export const stockSearch = staffQuery({
  args: { view: stockViewV, search: v.string() },
  handler: async (ctx, args) => {
    const words = args.search.toLowerCase().split(/\s+/).filter(Boolean);
    const scanned = await STOCK_VIEWS[args.view](
      ctx,
      await mainLocationId(ctx),
    ).take(VIEW_SCAN_LIMIT + 1);
    const rows = await levelRows(ctx, scanned.slice(0, VIEW_SCAN_LIMIT));
    return {
      rows: rows.filter((row) => {
        const text = `${row.title} ${row.sku}`.toLowerCase();
        return words.every((word) => text.includes(word));
      }),
      complete: scanned.length <= VIEW_SCAN_LIMIT,
    };
  },
});

export const stockSummary = staffQuery({
  args: {},
  handler: async (ctx) => {
    const main = await mainLocationId(ctx);
    async function tally(view: StockView, units: (level: Level) => number) {
      const levels = await STOCK_VIEWS[view](ctx, main).take(
        VIEW_SCAN_LIMIT + 1,
      );
      const counted = levels.slice(0, VIEW_SCAN_LIMIT);
      return {
        products: counted.length,
        units: counted.reduce((sum, level) => sum + units(level), 0),
        complete: levels.length <= VIEW_SCAN_LIMIT,
      };
    }
    const [inStock, reserved, low, out] = await Promise.all([
      tally("in_stock", (level) => level.onHand),
      tally("reserved", (level) => level.reserved),
      tally("low", () => 0),
      tally("out", () => 0),
    ]);
    return { inStock, reserved, low, out };
  },
});

export const stockForSku = staffQuery({
  args: { skuId: v.id("skus") },
  handler: async (ctx, args) => {
    const sku = await ctx.db.get(args.skuId);
    if (!sku) return null;
    const level = await levelAt(ctx, sku._id, await mainLocationId(ctx));
    return {
      ...stockRowOf(sku, level ?? { onHand: 0, reserved: 0 }),
      lastPhysicalMovementId: level?.lastPhysicalMovementId ?? null,
    };
  },
});

export const movementsPage = staffQuery({
  args: { skuId: v.id("skus"), paginationOpts: paginationOptsValidator },
  handler: async (ctx, args) => {
    const page = await ctx.db
      .query("inventoryMovements")
      .withIndex("by_sku", (q) => q.eq("skuId", args.skuId))
      .order("desc")
      .paginate(args.paginationOpts);
    const rows = await Promise.all(
      page.page.map(async (movement) => {
        const order = movement.fulfillmentOrderId
          ? await ctx.db.get(movement.fulfillmentOrderId)
          : null;
        const receipt = movement.receiptId
          ? await ctx.db.get(movement.receiptId)
          : null;
        return {
          _id: movement._id,
          at: movement._creationTime,
          type: movement.type,
          quantity: movement.quantity,
          delta: movement.delta ?? null,
          note: movement.note ?? null,
          correctionReference: movement.correctionReference ?? null,
          actorId: movement.actorId ?? null,
          order: order
            ? { _id: order._id, externalOrderId: order.externalOrderId }
            : null,
          receipt: receipt
            ? { _id: receipt._id, reference: receipt.reference }
            : null,
        };
      }),
    );
    return { ...page, page: rows };
  },
});

export const receiptsPage = staffQuery({
  args: { paginationOpts: paginationOptsValidator },
  handler: async (ctx, args) => {
    return await ctx.db
      .query("receipts")
      .order("desc")
      .paginate(args.paginationOpts);
  },
});

export const receiptDetail = staffQuery({
  args: { receiptId: v.id("receipts") },
  handler: async (ctx, args) => {
    const receipt = await ctx.db.get(args.receiptId);
    if (!receipt) return null;
    const { lines, adjustments, net } = await receiptQuantities(
      ctx,
      receipt._id,
    );
    return {
      receipt,
      corrections: adjustments.reverse().map((movement) => ({
        _id: movement._id,
        skuId: movement.skuId,
        reference: movement.correctionReference ?? null,
        at: movement._creationTime,
        delta: movement.delta ?? movement.quantity,
        note: movement.note,
      })),
      lines: await Promise.all(
        lines.map(async (line) => {
          const sku = await ctx.db.get(line.skuId);
          return {
            ...line,
            netReceived: net.get(line.skuId)!,
            sku: sku?.sku ?? "unknown",
            title: sku?.title ?? "Unknown SKU",
          };
        }),
      ),
      allocations: await describeAllocations(ctx, receipt.allocations),
    };
  },
});
