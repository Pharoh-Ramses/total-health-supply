import type { MetadataRoute } from "next";

import { publicIndexEntries } from "@/lib/cms/index-model";
import { readPublishedIndex } from "@/lib/cms/readers";
import { getMarketingOrigin } from "@/lib/origins";
import { marketingSitemap } from "@/lib/seo/marketing-index";

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const index = await readPublishedIndex({ stega: false });
  return marketingSitemap(getMarketingOrigin(), publicIndexEntries(index));
}
