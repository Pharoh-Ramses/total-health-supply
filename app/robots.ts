import type { MetadataRoute } from "next";

import { absoluteUrl, getSiteUrl } from "@/lib/seo/site";

/**
 * Allow public catalog crawls; keep admin, APIs, account, and checkout private.
 * Search/cart noindex can be refined per-route later; robots disallow is enough for now
 * for private commerce surfaces.
 */
export default function robots(): MetadataRoute.Robots {
  return {
    rules: {
      userAgent: "*",
      allow: "/",
      disallow: [
        "/admin",
        "/admin/",
        "/api/",
        "/account",
        "/account/",
        "/checkout",
        "/checkout/",
        "/cart",
        "/cart/",
        "/sign-in",
        "/sign-in/",
        "/sign-up",
        "/sign-up/",
      ],
    },
    sitemap: absoluteUrl("/sitemap.xml"),
    host: getSiteUrl(),
  };
}
