import type { MetadataRoute } from "next";

import { readPublicTopologyKind, readSiteIndexing } from "@ths/site-routing";
import { getMarketingOrigin } from "@/lib/origins";
import { marketingRobots } from "@/lib/seo/marketing-index";

export default function robots(): MetadataRoute.Robots {
  return marketingRobots(getMarketingOrigin(), {
    topology: readPublicTopologyKind(process.env),
    indexing: readSiteIndexing(process.env),
  });
}
