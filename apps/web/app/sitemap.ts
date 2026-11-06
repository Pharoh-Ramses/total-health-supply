import type { MetadataRoute } from "next";

import { readPublicTopologyKind } from "@ths/site-routing";
import {
  getCatalogSitemapEntries,
  getIndexSitemapEntries,
  getStaticSitemapEntries,
} from "@/lib/seo/sitemap-data";

export const revalidate = 3600;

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
