import type { MetadataRoute } from "next";

import { getMarketingOrigin } from "@/lib/origins";
import { marketingSitemap } from "@/lib/seo/marketing-index";

export default function sitemap(): MetadataRoute.Sitemap {
  return marketingSitemap(getMarketingOrigin());
}
