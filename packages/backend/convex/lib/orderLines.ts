import type { Doc, Id } from "../_generated/dataModel";
import type { MutationCtx, QueryCtx } from "../_generated/server";

export type LineInput = {
  skuId?: Id<"skus">;
  sku: string;
  title: string;
  quantity: number;
  unitPrice: number;
  lineTotal: number;
};

/**
 * The SKU a sold line refers to. A Woo variation or product id wins, then the
 * SKU string. A product merged into another SKU shares that SKU string, so the
 * string match finds it.
 */
export async function matchSku(
  ctx: QueryCtx,
  ref: { wooIds: number[]; sku: string },
): Promise<Doc<"skus"> | null> {
  for (const wooId of ref.wooIds) {
    if (wooId <= 0) continue;
    const byId = await ctx.db
      .query("skus")
      .withIndex("by_woo_commerce_id", (q) => q.eq("wooCommerceId", wooId))
      .first();
    if (byId) return byId;
  }
  const code = ref.sku.trim();
  if (code === "") return null;
  return await ctx.db
    .query("skus")
    .withIndex("by_sku", (q) => q.eq("sku", code))
    .first();
}

/** Lines for an order whose items carry only a SKU string, as Square checkout writes them. */
export async function linesFromItems(
  ctx: QueryCtx,
  order: Doc<"storefrontOrders">,
): Promise<LineInput[]> {
  return await Promise.all(
    order.lineItems.map(async (item) => {
      const sku = await matchSku(ctx, { wooIds: [], sku: item.sku });
      return {
        ...(sku ? { skuId: sku._id } : {}),
        sku: item.sku,
        title: item.title,
        quantity: item.quantity,
        unitPrice: item.unitPrice,
        lineTotal: item.lineTotal,
      };
    }),
  );
}

type LineRow = Omit<Doc<"storefrontOrderLines">, "_id" | "_creationTime">;

function sameRow(stored: Doc<"storefrontOrderLines">, wanted: LineRow): boolean {
  const { _id, _creationTime, ...rest } = stored;
  const keys = new Set([...Object.keys(rest), ...Object.keys(wanted)]);
  for (const key of keys) {
    if (rest[key as keyof LineRow] !== wanted[key as keyof LineRow]) return false;
  }
  return true;
}

/**
 * Makes an order's line rows match `lines`, stamped with the order's status
 * and date. Rows already right are left alone, so a repeat writes nothing.
 * Returns whether any row changed.
 */
export async function writeOrderLines(
  ctx: MutationCtx,
  order: Doc<"storefrontOrders">,
  lines: LineInput[],
): Promise<boolean> {
  const stored = await ctx.db
    .query("storefrontOrderLines")
    .withIndex("by_order", (q) => q.eq("orderId", order._id))
    .collect();
  const byPosition = new Map<number, Doc<"storefrontOrderLines">>();
  let changed = false;
  for (const row of stored) {
    if (row.position < lines.length && !byPosition.has(row.position)) {
      byPosition.set(row.position, row);
    } else {
      await ctx.db.delete(row._id);
      changed = true;
    }
  }
  for (const [position, line] of lines.entries()) {
    const wanted: LineRow = {
      orderId: order._id,
      storefrontId: order.storefrontId,
      position,
      ...(line.skuId ? { skuId: line.skuId } : {}),
      sku: line.sku,
      title: line.title,
      quantity: line.quantity,
      unitPrice: line.unitPrice,
      lineTotal: line.lineTotal,
      orderedAt: order.createdAt,
      status: order.status,
    };
    const current = byPosition.get(position);
    if (current === undefined) {
      await ctx.db.insert("storefrontOrderLines", wanted);
      changed = true;
    } else if (!sameRow(current, wanted)) {
      await ctx.db.replace(current._id, wanted);
      changed = true;
    }
  }
  return changed;
}
