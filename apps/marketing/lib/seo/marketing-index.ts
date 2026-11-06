import type { MetadataRoute } from "next";

import { marketingCanonical, type Origin } from "@/lib/origins";
import { marketingRoutes, type RouteKind } from "@/lib/routes";

const CHANGE_FREQUENCY: Record<
  RouteKind,
  MetadataRoute.Sitemap[number]["changeFrequency"]
> = {
  home: "daily",
  practice: "monthly",
  contact: "monthly",
  policy: "yearly",
};

const PRIORITY: Record<RouteKind, number> = {
  home: 1,
  practice: 0.7,
  contact: 0.6,
  policy: 0.3,
};

export function marketingSitemap(
  origin: Origin,
  now = new Date(),
): MetadataRoute.Sitemap {
  return marketingRoutes().map((route) => ({
    url: marketingCanonical(route.path, origin),
    lastModified: now,
    changeFrequency: CHANGE_FREQUENCY[route.kind],
    priority: PRIORITY[route.kind],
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
      disallow: [...SHOP_OWNED_PREFIXES],
    },
    sitemap: marketingCanonical("/sitemap.xml", origin),
    host: origin,
  };
}
