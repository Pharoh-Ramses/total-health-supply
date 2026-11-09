import type { MetadataRoute } from "next";

import { getCatalogSitemapEntries } from "@/lib/seo/sitemap-data";

export const revalidate = 3600;

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  return getCatalogSitemapEntries();
}
