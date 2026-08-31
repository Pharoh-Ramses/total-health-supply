import { api } from "@ths/backend/api";
import type { PromoCard } from "@/lib/content/homepage-types";
import { getConvexHttpClient } from "@/lib/convex/client";
import { THS_STOREFRONT_SLUG } from "@/lib/catalog/storefront";

export async function getThsPromotions(): Promise<PromoCard[]> {
  const client = getConvexHttpClient();
  if (!client) return [];

  try {
    const promotions = await client.query(api.promotions.listActive, {
      storefrontSlug: THS_STOREFRONT_SLUG,
      now: Date.now(),
    });

    return promotions.map((promo) => ({
      enabled: true,
      eyebrow: "Sale",
      headline: promo.headline,
      description: promo.description ?? undefined,
      ctaLabel: "Shop now",
      ctaHref: promo.skuCode
        ? `/search?q=${encodeURIComponent(promo.skuCode)}`
        : "/products",
      emphasis: "featured" as const,
    }));
  } catch (error) {
    console.warn("[convex] promotions unavailable", error);
    return [];
  }
}
