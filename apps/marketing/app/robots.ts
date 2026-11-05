import type { MetadataRoute } from "next";

import { getMarketingOrigin } from "@/lib/origins";
import { marketingRobots } from "@/lib/seo/marketing-index";

export default function robots(): MetadataRoute.Robots {
  return marketingRobots(getMarketingOrigin());
}
