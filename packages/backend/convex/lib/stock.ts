import { ConvexError } from "convex/values";

import type { Doc, Id } from "../_generated/dataModel";
import type { MutationCtx, QueryCtx } from "../_generated/server";
import { availableQuantity as available } from "./domain";
import { syncListingsForSku } from "./listings";
import { moveCounted } from "./queues";

export type Level = { onHand: number; reserved: number };

export type StockEffect =
  | { kind: "receive"; quantity: number }
  | { kind: "reserve"; quantity: number }
  | { kind: "release"; quantity: number }
  | { kind: "consume"; quantity: number }
  | { kind: "count"; onHand: number }
  | { kind: "correct"; delta: number };

export type StockRefusal =
  | { code: "invalid_quantity"; message: string }
  | { code: "short"; message: string; available: number }
  | { code: "below_reserved"; message: string; reserved: number }
  | { code: "over_release"; message: string; reserved: number };

export type Cause = {
  note?: string;
  orderId?: Id<"fulfillmentOrders">;
  receiptId?: Id<"receipts">;
  correctionReference?: string;
  actorId?: string;
};

export { availableQuantity as available } from "./domain";

function isUnits(value: number): boolean {
  return Number.isSafeInteger(value) && value > 0;
}

export function fold(
  level: Level,
  effect: StockEffect,
): { ok: true; level: Level } | { ok: false; refusal: StockRefusal } {
  const invalid = (message: string) => ({
    ok: false as const,
    refusal: { code: "invalid_quantity" as const, message },
  });
  switch (effect.kind) {
    case "receive":
      if (!isUnits(effect.quantity))
        return invalid("Quantity must be a whole number above zero.");
      if (!Number.isSafeInteger(level.onHand + effect.quantity))
        return invalid("The resulting on-hand quantity is too large.");
      return {
        ok: true,
        level: {
          onHand: level.onHand + effect.quantity,
          reserved: level.reserved,
        },
      };
    case "reserve":
      if (!isUnits(effect.quantity))
        return invalid("Quantity must be a whole number above zero.");
      if (available(level) < effect.quantity) {
        return {
          ok: false,
          refusal: {
            code: "short",
            message: "Not enough free stock to reserve.",
            available: available(level),
          },
        };
      }
      return {
        ok: true,
        level: {
          onHand: level.onHand,
          reserved: level.reserved + effect.quantity,
        },
      };
    case "release":
      if (!isUnits(effect.quantity))
        return invalid("Quantity must be a whole number above zero.");
      if (level.reserved < effect.quantity) {
        return {
          ok: false,
          refusal: {
            code: "over_release",
            message: "Cannot release more than is reserved.",
            reserved: level.reserved,
          },
        };
      }
      return {
        ok: true,
        level: {
          onHand: level.onHand,
          reserved: level.reserved - effect.quantity,
        },
      };
    case "consume":
      if (!isUnits(effect.quantity))
        return invalid("Quantity must be a whole number above zero.");
      if (level.reserved < effect.quantity || level.onHand < effect.quantity) {
        return {
          ok: false,
          refusal: {
            code: "over_release",
            message: "Cannot ship more than is on hand and reserved.",
            reserved: level.reserved,
          },
        };
      }
      return {
        ok: true,
        level: {
          onHand: level.onHand - effect.quantity,
          reserved: level.reserved - effect.quantity,
        },
      };
    case "count":
      if (!Number.isSafeInteger(effect.onHand) || effect.onHand < 0)
        return invalid("A count must be a whole number, zero or more.");
      if (effect.onHand < level.reserved) {
        return {
          ok: false,
          refusal: {
            code: "below_reserved",
            message: `On hand cannot go below the ${level.reserved} reserved for orders.`,
            reserved: level.reserved,
          },
        };
      }
      return {
        ok: true,
        level: { onHand: effect.onHand, reserved: level.reserved },
      };
    case "correct": {
      if (!Number.isSafeInteger(effect.delta) || effect.delta === 0)
        return invalid("A correction must be a whole number other than zero.");
      const onHand = level.onHand + effect.delta;
      if (!Number.isSafeInteger(onHand))
        return invalid("The resulting on-hand quantity is too large.");
      if (onHand < level.reserved) {
        return {
          ok: false,
          refusal: {
            code: "below_reserved",
            message: `On hand cannot go below the ${level.reserved} reserved for orders.`,
            reserved: level.reserved,
          },
        };
      }
      return { ok: true, level: { onHand, reserved: level.reserved } };
    }
  }
}

export function onHandDelta(before: Level, after: Level): number {
  return after.onHand - before.onHand;
}

const MOVEMENT_TYPE = {
  receive: "receive",
  reserve: "reserve",
  release: "release",
  consume: "ship",
  count: "adjust",
  correct: "adjust",
} as const satisfies Record<
  StockEffect["kind"],
  Doc<"inventoryMovements">["type"]
>;

function lowFlag(
  threshold: number | undefined,
  level: Level,
): boolean | undefined {
  return threshold === undefined ? undefined : available(level) <= threshold;
}

/** Recomputes the low-stock flag after a threshold change. Quantities stay as they are. */
export async function refreshLowStock(ctx: MutationCtx, skuId: Id<"skus">) {
  const sku = await ctx.db.get(skuId);
  const level = await levelAt(ctx, skuId, await mainLocationId(ctx));
  if (!sku) return;
  if (!level) {
    if (sku.lowStockThreshold !== undefined) {
      await moveCounted(ctx, "stock", undefined, "low");
      await ctx.db.insert("inventoryLevels", {
        skuId,
        locationId: await mainLocationId(ctx),
        onHand: 0,
        reserved: 0,
        low: true,
      });
    }
    return;
  }
  const low = lowFlag(sku.lowStockThreshold, level);
  if (level.low === low) return;
  await moveCounted(
    ctx,
    "stock",
    level.low ? "low" : undefined,
    low ? "low" : undefined,
  );
  await ctx.db.patch(level._id, { low });
}

export async function mainLocationId(
  ctx: QueryCtx | MutationCtx,
): Promise<Id<"locations">> {
  const main = await ctx.db
    .query("locations")
    .withIndex("by_code", (q) => q.eq("code", "MAIN"))
    .unique();
  if (!main)
    throw new ConvexError({
      code: "no_warehouse",
      message: "MAIN warehouse location is missing.",
    });
  return main._id;
}

export async function levelAt(
  ctx: QueryCtx | MutationCtx,
  skuId: Id<"skus">,
  locationId: Id<"locations">,
) {
  return await ctx.db
    .query("inventoryLevels")
    .withIndex("by_sku_location", (q) =>
      q.eq("skuId", skuId).eq("locationId", locationId),
    )
    .unique();
}

export async function mainLevel(
  ctx: QueryCtx | MutationCtx,
  skuId: Id<"skus">,
): Promise<Level> {
  const level = await levelAt(ctx, skuId, await mainLocationId(ctx));
  return level
    ? { onHand: level.onHand, reserved: level.reserved }
    : { onHand: 0, reserved: 0 };
}

/**
 * The only writer of inventoryLevels and inventoryMovements. Each call appends
 * one movement, patches the MAIN level, and refreshes listing projections in
 * the caller's transaction.
 */
export async function moveStock(
  ctx: MutationCtx,
  input: { skuId: Id<"skus">; effect: StockEffect; cause?: Cause },
): Promise<{
  before: Level;
  after: Level;
  movementId: Id<"inventoryMovements">;
}> {
  const locationId = await mainLocationId(ctx);
  const existing = await levelAt(ctx, input.skuId, locationId);
  const before = existing
    ? { onHand: existing.onHand, reserved: existing.reserved }
    : { onHand: 0, reserved: 0 };
  const folded = fold(before, input.effect);
  if (!folded.ok) {
    const sku = await ctx.db.get(input.skuId);
    throw new ConvexError({
      ...folded.refusal,
      sku: sku?.sku ?? String(input.skuId),
    });
  }
  const sku = await ctx.db.get(input.skuId);
  const low = lowFlag(sku?.lowStockThreshold, folded.level);
  const effect = input.effect;
  const quantity =
    effect.kind === "count"
      ? effect.onHand
      : effect.kind === "correct"
        ? effect.delta
        : effect.quantity;
  const cause = input.cause ?? {};
  const movementId = await ctx.db.insert("inventoryMovements", {
    skuId: input.skuId,
    locationId,
    type: MOVEMENT_TYPE[effect.kind],
    quantity,
    delta: folded.level.onHand - before.onHand,
    ...(cause.note ? { note: cause.note } : {}),
    ...(cause.orderId ? { fulfillmentOrderId: cause.orderId } : {}),
    ...(cause.receiptId ? { receiptId: cause.receiptId } : {}),
    ...(cause.correctionReference
      ? { correctionReference: cause.correctionReference }
      : {}),
    ...(cause.actorId ? { actorId: cause.actorId } : {}),
  });
  const lastPhysicalMovementId =
    effect.kind === "reserve" || effect.kind === "release"
      ? existing?.lastPhysicalMovementId
      : movementId;
  const level = { ...folded.level, low, lastPhysicalMovementId };
  await moveCounted(
    ctx,
    "stock",
    existing?.low ? "low" : undefined,
    low ? "low" : undefined,
  );
  if (existing) {
    await ctx.db.patch(existing._id, level);
  } else {
    await ctx.db.insert("inventoryLevels", {
      skuId: input.skuId,
      locationId,
      ...level,
    });
  }
  await syncListingsForSku(ctx, input.skuId);
  return { before, after: folded.level, movementId };
}
