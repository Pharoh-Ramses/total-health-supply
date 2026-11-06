import type { MetadataRoute } from "next";

import { readPublicTopologyKind } from "@ths/site-routing";
import {
  getCatalogSitemapEntries,
  getIndexSitemapEntries,
  getStaticSitemapEntries,
} from "@/lib/seo/sitemap-data";

/** Revalidate core URL set hourly as categories and practice pages change. */
export const revalidate = 3600;

/**
 * Standalone `/sitemap.xml` stays the editorial plus catalog urlset.
 * Composite public discovery uses marketing's editorial urlset and the shop
 * sitemap index under `/shop-static`. This route is then only the catalog urlset.
 * Product URLs stay in `/products/sitemap/[id].xml`.
 */
export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  if (readPublicTopologyKind(process.env) === "composite") {
    return getCatalogSitemapEntries();
  }
  try {
    return await getIndexSitemapEntries();
  } catch (error) {
    console.warn("[seo/sitemap] index sitemap failed", error);
    return getStaticSitemapEntries();
  }
}
