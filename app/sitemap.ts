import type { MetadataRoute } from "next";

import {
  PRODUCTS_PER_SITEMAP,
  countPublishedProductsForSitemap,
  getIndexSitemapEntries,
  getProductSitemapEntries,
  getStaticSitemapEntries,
} from "@/lib/seo/sitemap-data";

/** Revalidate sitemap index membership and URL sets hourly as the catalog changes. */
export const revalidate = 3600;

/**
 * Multi-sitemap generation for a large product catalog (~68k).
 * - id 0: homepage, practices, legal, categories, catalog index routes
 * - id 1..N: published + catalog-visible + in-stock/backorder product detail URLs
 *
 * Served as `/sitemap.xml` (index) and `/sitemap/[id].xml`.
 * Next.js 16: `id` is a Promise resolving to a string.
 */
export async function generateSitemaps(): Promise<Array<{ id: number }>> {
  try {
    const productCount = await countPublishedProductsForSitemap();
    const productSitemapCount =
      productCount > 0 ? Math.ceil(productCount / PRODUCTS_PER_SITEMAP) : 0;

    // Always include index sitemap (id 0); product sitemaps start at id 1.
    return Array.from({ length: productSitemapCount + 1 }, (_, id) => ({ id }));
  } catch (error) {
    console.warn("[seo/sitemap] generateSitemaps failed", error);
    return [{ id: 0 }];
  }
}

export default async function sitemap(props: {
  id: Promise<string>;
}): Promise<MetadataRoute.Sitemap> {
  const id = Number.parseInt(await props.id, 10);

  if (!Number.isFinite(id) || id < 0) {
    return getStaticSitemapEntries();
  }

  if (id === 0) {
    try {
      return await getIndexSitemapEntries();
    } catch (error) {
      console.warn("[seo/sitemap] index sitemap failed", error);
      return getStaticSitemapEntries();
    }
  }

  // Product batch pages: sitemap id 1 => product page index 0, etc.
  try {
    return await getProductSitemapEntries(id - 1);
  } catch (error) {
    console.warn(`[seo/sitemap] product sitemap id=${id} failed`, error);
    return [];
  }
}
