import { api } from "@ths/backend/api";

import { getProductsByIds } from "@/lib/catalog/queries";
import type { ProductListItem } from "@/lib/catalog/types";
import { getShopperConvexClient } from "@/lib/convex/client";
import type { Member, MemberStatus } from "@/lib/members/onboarding";

async function requireShopperClient() {
  const client = await getShopperConvexClient();
  if (!client) throw new Error("Sign in to continue.");
  return client;
}

export async function getMemberStatus(): Promise<MemberStatus> {
  return (await requireShopperClient()).query(api.members.status, {});
}

export async function getSalespeople() {
  return (await requireShopperClient()).query(api.members.salespeople, {});
}

/** The member's saved products as catalog items, newest first. A product no longer listed drops out. */
export async function getSavedProductItems(saved: Member["saved"]): Promise<ProductListItem[]> {
  const products = await getProductsByIds(saved.map((row) => row.skuId));
  const byId = new Map(products.map((product) => [product._id, product]));
  return saved.flatMap((row) => byId.get(row.skuId) ?? []);
}
