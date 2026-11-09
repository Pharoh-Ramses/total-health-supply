import { api } from "@ths/backend/api";
import { ConvexHttpClient } from "convex/browser";
import { stegaClean } from "next-sanity";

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

export async function getPublicHighlightsByIds(
  ids: readonly string[],
): Promise<PublicHighlight[] | null> {
  const wanted = ids.map((id) => stegaClean(id).trim()).filter(Boolean).slice(0, 50);
  if (wanted.length === 0) return [];
  const client = convexClient();
  if (!client) return null;

  try {
    const rows = await client.query(api.storefronts.getListingsByIds, {
      storefrontSlug: THS_STOREFRONT_SLUG,
      skuIds: [...wanted],
      now: Date.now(),
    });
    return rows.flatMap((row) => {
      const highlight = parsePublicHighlight(row);
      return highlight ? [highlight] : [];
    });
  } catch {
    console.warn("[marketing] curated highlights unavailable");
    return null;
  }
}

export async function getPublicCatalogCounts(): Promise<{
  productCount: number;
  brandCount: number;
}> {
  const counts = await getLiveCatalogCounts();
  return counts ?? { productCount: 0, brandCount: 0 };
}

export async function getLiveCatalogCounts(): Promise<{
  productCount: number;
  brandCount: number;
} | null> {
  const client = convexClient();
  if (!client) return null;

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
    return null;
  }
}

export type PublicPromotionCard = {
  id: string;
  headline: string;
  description: string | null;
  href: string;
};

export async function getPublicPromotionsById(
  ids: readonly string[],
): Promise<Map<string, PublicPromotionCard>> {
  const wanted = new Set(ids.map((id) => stegaClean(id).trim()).filter(Boolean));
  const cards = new Map<string, PublicPromotionCard>();
  if (wanted.size === 0) return cards;

  const client = convexClient();
  if (!client) return cards;

  try {
    const rows = await client.query(api.promotions.listForStorefront, {
      storefrontSlug: THS_STOREFRONT_SLUG,
    });
    for (const promo of rows) {
      if (!promo.enabled || !wanted.has(promo._id)) continue;
      const headline = publicPromotionCopy(promo.headline);
      if (!headline) continue;
      const sku = promo.skuCode?.trim();
      cards.set(promo._id, {
        id: promo._id,
        headline,
        description: publicPromotionCopy(promo.description),
        href: sku ? `/search?q=${encodeURIComponent(sku)}` : "/products",
      });
    }
  } catch {
    console.warn("[marketing] public promotions unavailable");
  }

  return cards;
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
