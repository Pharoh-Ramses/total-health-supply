import type { MetadataRoute } from "next";

import type { IndexEntry } from "@/lib/cms/index-model";
import { marketingCanonical, type Origin } from "@/lib/origins";
import type { RouteKind } from "@/lib/routes";
import { SHOP_SITEMAP_INDEX_PATH } from "@ths/site-routing";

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
  individual: "monthly",
  credit: "monthly",
  policy: "yearly",
};

const PRIORITY: Record<RouteKind, number> = {
  home: 1,
  practice: 0.7,
  landing: 0.6,
  contact: 0.6,
  quote: 0.6,
  ordering: 0.5,
  individual: 0.6,
  credit: 0.5,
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

const COMPOSITE_PRIVATE_PREFIXES = [
  "/cart",
  "/checkout",
  "/account",
  "/member",
  "/sign-in",
  "/sign-up",
  "/manage",
  "/__clerk",
  "/api/",
  "/studio",
  "/api/draft-mode",
] as const;

export type MarketingDiscoveryMode = {
  topology: "standalone" | "composite";
  indexing: "private" | "public";
};

const STANDALONE_PUBLIC: MarketingDiscoveryMode = {
  topology: "standalone",
  indexing: "public",
};

export function marketingRobots(
  origin: Origin,
  mode: MarketingDiscoveryMode = STANDALONE_PUBLIC,
): MetadataRoute.Robots {
  if (mode.indexing === "private") {
    return {
      rules: { userAgent: "*", disallow: "/" },
      host: origin,
    };
  }
  if (mode.topology === "composite") {
    return {
      rules: {
        userAgent: "*",
        allow: ["/", "/products", "/categories"],
        disallow: [...COMPOSITE_PRIVATE_PREFIXES],
      },
      sitemap: [
        marketingCanonical("/sitemap.xml", origin),
        marketingCanonical(SHOP_SITEMAP_INDEX_PATH, origin),
      ],
      host: origin,
    };
  }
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
