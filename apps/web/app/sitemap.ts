import type { MetadataRoute } from "next";

import {
  getIndexSitemapEntries,
  getStaticSitemapEntries,
} from "@/lib/seo/sitemap-data";

/** Revalidate core URL set hourly as categories and practice pages change. */
export const revalidate = 3600;

/**
 * Public sitemap index of crawlable marketing and catalog surfaces.
 * Product detail URLs live in `/products/sitemap/[id].xml` (see that file’s
 * `generateSitemaps`) so this route stays a single `/sitemap.xml` urlset.
 */
export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  try {
    return await getIndexSitemapEntries();
  } catch (error) {
    console.warn("[seo/sitemap] index sitemap failed", error);
    return getStaticSitemapEntries();
  }
}
