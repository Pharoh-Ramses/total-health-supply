import type { MetadataRoute } from "next";

import {
  PRODUCTS_PER_SITEMAP,
  countPublishedProductsForSitemap,
  getProductSitemapEntries,
} from "@/lib/seo/sitemap-data";

/** Revalidate product shards hourly as stock and catalog visibility change. */
export const revalidate = 3600;

/**
 * Multi-sitemap product shards (~68k SKUs).
 * Served at `/products/sitemap/[id].xml`. Next.js 16: `id` is Promise<string>.
 */
export async function generateSitemaps(): Promise<Array<{ id: number }>> {
  try {
    const productCount = await countPublishedProductsForSitemap();
    if (productCount <= 0) return [];
    const productSitemapCount = Math.ceil(productCount / PRODUCTS_PER_SITEMAP);
    return Array.from({ length: productSitemapCount }, (_, id) => ({ id }));
  } catch (error) {
    console.warn("[seo/sitemap] generateSitemaps failed", error);
    return [];
  }
}

export default async function sitemap(props: {
  id: Promise<string>;
}): Promise<MetadataRoute.Sitemap> {
  const id = Number.parseInt(await props.id, 10);

  if (!Number.isFinite(id) || id < 0) {
    return [];
  }

  try {
    return await getProductSitemapEntries(id);
  } catch (error) {
    console.warn(`[seo/sitemap] product sitemap id=${id} failed`, error);
    return [];
  }
}
