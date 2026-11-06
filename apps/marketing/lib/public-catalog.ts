import { api } from "@ths/backend/api";
import { ConvexHttpClient } from "convex/browser";

import type { PromoCard } from "@/lib/content/homepage-types";
import { parsePublicHighlight, type PublicHighlight } from "@/lib/highlights";
import { publicPromotionCopy } from "@/lib/public-copy";

const THS_STOREFRONT_SLUG = "ths";

function convexClient(): ConvexHttpClient | null {
  const url = process.env.NEXT_PUBLIC_CONVEX_URL?.trim();
  if (!url) return null;
  return new ConvexHttpClient(url);
}

export async function getPublicHighlights(
  limit = 8,
): Promise<PublicHighlight[]> {
  const client = convexClient();
  if (!client) return [];

  try {
    const rows = await client.query(api.storefronts.featured, {
      storefrontSlug: THS_STOREFRONT_SLUG,
      now: Date.now(),
      limit,
    });
    return rows.flatMap((row) => {
      const highlight = parsePublicHighlight(row);
      return highlight ? [highlight] : [];
    });
  } catch {
    console.warn("[marketing] public highlights unavailable");
    return [];
  }
}

export async function getPublicCatalogCounts(): Promise<{
  productCount: number;
  brandCount: number;
}> {
  const client = convexClient();
  if (!client) return { productCount: 0, brandCount: 0 };

  try {
    const stats = await client.query(api.storefronts.stats, {
      storefrontSlug: THS_STOREFRONT_SLUG,
    });
    return {
      productCount: stats.listingCount,
      brandCount: stats.brandCount,
    };
  } catch {
    console.warn("[marketing] public catalog counts unavailable");
    return { productCount: 0, brandCount: 0 };
  }
}

export async function getPublicPromotions(): Promise<PromoCard[]> {
  const client = convexClient();
  if (!client) return [];

  try {
    const rows = await client.query(api.promotions.listForStorefront, {
      storefrontSlug: THS_STOREFRONT_SLUG,
    });
    const cards: PromoCard[] = [];
    for (const promo of rows) {
      if (!promo.enabled) continue;
      const headline = publicPromotionCopy(promo.headline);
      if (!headline) continue;
      const sku = promo.skuCode?.trim();
      cards.push({
        enabled: true,
        eyebrow: "Sale",
        headline,
        description: publicPromotionCopy(promo.description),
        ctaLabel: "Shop now",
        ctaHref: sku ? `/search?q=${encodeURIComponent(sku)}` : "/products",
        emphasis: "featured",
        imageUrl: null,
        imageAlt: null,
        product: null,
      });
    }
    return cards;
  } catch {
    console.warn("[marketing] public promotions unavailable");
    return [];
  }
}
