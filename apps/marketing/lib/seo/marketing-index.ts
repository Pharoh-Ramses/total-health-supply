import type { MetadataRoute } from "next";

import type { IndexEntry } from "@/lib/cms/index-model";
import { marketingCanonical, type Origin } from "@/lib/origins";
import type { RouteKind } from "@/lib/routes";

const CHANGE_FREQUENCY: Record<
  RouteKind,
  MetadataRoute.Sitemap[number]["changeFrequency"]
> = {
  home: "daily",
  practice: "monthly",
  landing: "monthly",
  contact: "monthly",
  quote: "monthly",
  ordering: "monthly",
  policy: "yearly",
};

const PRIORITY: Record<RouteKind, number> = {
  home: 1,
  practice: 0.7,
  landing: 0.6,
  contact: 0.6,
  quote: 0.6,
  ordering: 0.5,
  policy: 0.3,
};

export function marketingSitemap(
  origin: Origin,
  entries: readonly IndexEntry[],
  now = new Date(),
): MetadataRoute.Sitemap {
  return entries
    .filter((entry) => !entry.noIndex)
    .map((entry) => ({
      url: marketingCanonical(entry.path, origin),
      lastModified: entry.updatedAt ? new Date(entry.updatedAt) : now,
      changeFrequency: CHANGE_FREQUENCY[entry.kind],
      priority: PRIORITY[entry.kind],
    }));
}

const SHOP_OWNED_PREFIXES = [
  "/products",
  "/categories",
  "/search",
  "/cart",
  "/checkout",
  "/account",
  "/sign-in",
  "/sign-up",
  "/manage",
  "/api/search",
  "/api/checkout",
  "/api/shipstation",
] as const;

export function marketingRobots(origin: Origin): MetadataRoute.Robots {
  return {
    rules: {
      userAgent: "*",
      allow: "/",
      disallow: [...SHOP_OWNED_PREFIXES, "/studio", "/api/draft-mode"],
    },
    sitemap: marketingCanonical("/sitemap.xml", origin),
    host: origin,
  };
}
