import { api } from "@ths/backend/api";
import { ConvexHttpClient } from "convex/browser";
import { stegaClean } from "next-sanity";

import type { HomepageAnnouncement } from "@/lib/content/homepage-types";
import type { PublishedIndex } from "@/lib/cms/types";
import { productReference } from "@/lib/featured-supplies";
import { parsePublicHighlight, type PublicHighlight } from "@/lib/highlights";
import { publicPromotionCopy, publicSale } from "@/lib/public-copy";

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
  const wanted = [...new Set(ids.map((id) => productReference(stegaClean(id).trim())).filter(Boolean))];
  if (wanted.length === 0) return [];
  const client = convexClient();
  if (!client) return null;

  try {
    const rows = [];
    for (let i = 0; i < wanted.length; i += 50) {
      rows.push(...await client.query(api.storefronts.getListingsByIds, {
        storefrontSlug: THS_STOREFRONT_SLUG,
        skuIds: wanted.slice(i, i + 50),
        now: Date.now(),
      }));
    }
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
    const now = Date.now();
    const active = rows.filter((promo) =>
      wanted.has(promo._id) && promo.enabled && promo.startsAt <= now &&
      (promo.endsAt == null || promo.endsAt >= now),
    );
    const skuIds = active.flatMap((promo) => promo.skuId ? [promo.skuId] : []);
    const sales = await getSales(skuIds);
    for (const promo of active) {
      if (promo.skuId) {
        const sale = sales.get(promo.skuId);
        if (sale) cards.set(promo._id, { ...sale, id: promo._id });
        continue;
      }
      const headline = publicPromotionCopy(promo.headline);
      if (headline) {
        cards.set(promo._id, {
          id: promo._id,
          headline,
          description: publicPromotionCopy(promo.description),
          href: "/products",
        });
      }
    }
  } catch {
    console.warn("[marketing] public promotions unavailable");
  }
  return cards;
}

async function getSales(skuIds: string[]) {
  const sales = new Map<string, PublicPromotionCard>();
  if (skuIds.length === 0) return sales;
  const client = convexClient();
  if (!client) return sales;
  const rows = await client.query(api.storefronts.getListingsByIds, {
    storefrontSlug: THS_STOREFRONT_SLUG,
    skuIds,
    now: Date.now(),
  });
  for (const row of rows) {
    const sale = publicSale(row);
    if (sale) sales.set(row.skuId, sale);
  }
  return sales;
}

export async function getAnnouncement(
  settings: PublishedIndex["settings"],
  lookup = getSales,
): Promise<HomepageAnnouncement | null> {
  if (!settings?.announcementEnabled) return null;
  const text = publicPromotionCopy(stegaClean(settings.announcementText ?? ""));
  const href = stegaClean(settings.announcementHref ?? "").trim();
  const label = stegaClean(settings.announcementLabel ?? "").trim();
  if (!text) return null;
  if (href.startsWith("/products/")) {
    const url = new URL(href, "https://shop.invalid");
    const sku = url.searchParams.get("sku")?.trim();
    if (!sku) return null;
    try {
      const sales = await lookup([sku]);
      const sale = sales.values().next().value;
      if (!sale || sale.href !== `${url.pathname}?sku=${encodeURIComponent(sku)}`) return null;
      return {
        enabled: true,
        text: sale.headline,
        ctaHref: sale.href,
        ctaLabel: "Shop now",
        dismissible: true,
      };
    } catch {
      console.warn("[marketing] sale unavailable");
      return null;
    }
  }
  if (/[$%]|\b(sale|discount|off|save|deal)\b/i.test(`${text} ${label}`) || href.startsWith("/search")) {
    return null;
  }
  return { enabled: true, text, ctaHref: href || null, ctaLabel: label || "Learn more", dismissible: true };
}
