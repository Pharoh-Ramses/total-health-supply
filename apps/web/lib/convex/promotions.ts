import { ConvexHttpClient } from "convex/browser";

import { api } from "@ths/backend/api";
import type { PromoCard } from "@/lib/payload/homepage-types";

export function getConvexHttpClient() {
  const url = process.env.NEXT_PUBLIC_CONVEX_URL?.trim();
  if (!url) return null;
  return new ConvexHttpClient(url);
}

export async function getThsPromotions(): Promise<PromoCard[]> {
  const client = getConvexHttpClient();
  if (!client) return [];

  try {
    const promotions = await client.query(api.promotions.listForStorefront, {
      storefrontSlug: "ths",
    });

    return promotions
      .filter((promo) => promo.enabled)
      .map((promo) => ({
        enabled: true,
        eyebrow: "Sale",
        headline: promo.headline,
        description: promo.description ?? undefined,
        ctaLabel: "Shop now",
        ctaHref: promo.skuCode ? `/search?q=${encodeURIComponent(promo.skuCode)}` : "/products",
        emphasis: "featured" as const,
      }));
  } catch (error) {
    console.warn("[convex] promotions unavailable", error);
    return [];
  }
}
