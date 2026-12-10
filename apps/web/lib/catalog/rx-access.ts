import { api } from "@ths/backend/api";

import { getPricedProductBySlug } from "@/lib/catalog/queries";
import { isRxProduct } from "@/lib/catalog/rx-price";
import type { ProductDetail } from "@/lib/catalog/types";
import { getShopperConvexClient } from "@/lib/convex/client";

/** Whether the signed-in shopper's client has Rx approval in some state. A signed-out shopper has none. */
export async function shopperHasRxApproval(): Promise<boolean> {
  const client = await getShopperConvexClient();
  if (!client) return false;
  return (await client.query(api.commerce.rxAccess, {})).kind === "approved";
}

/** A catalog page holds at most this many products. */
export const RX_SLUG_LIMIT = 48;

/** The Rx products among `slugs` with their prices, keyed by the slug asked for. None when the shopper's client lacks Rx approval. */
export async function rxProductsForShopper(slugs: ReadonlyArray<string>): Promise<Record<string, ProductDetail>> {
  if (slugs.length === 0 || !(await shopperHasRxApproval())) return {};
  const wanted = slugs.slice(0, RX_SLUG_LIMIT);
  const products = await Promise.all(wanted.map(getPricedProductBySlug));
  return Object.fromEntries(
    wanted.flatMap((slug, index) => {
      const product = products[index];
      return product && isRxProduct(product) ? [[slug, product]] : [];
    }),
  );
}
