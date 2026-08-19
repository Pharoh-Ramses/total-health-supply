import type { MetadataRoute } from "next";

import { absoluteUrl } from "@/lib/seo/site";

/**
 * Allow public catalog crawls; keep admin, APIs, account, and checkout private.
 * Search/cart noindex can be refined per-route later; robots disallow is enough for now
 * for private commerce surfaces. Prefix form covers trailing-slash variants.
 */
export default function robots(): MetadataRoute.Robots {
  return {
    rules: {
      userAgent: "*",
      allow: "/",
      disallow: [
        "/admin",
        "/manage",
        "/api/",
        "/account",
        "/checkout",
        "/cart",
        "/sign-in",
        "/sign-up",
      ],
    },
    sitemap: absoluteUrl("/sitemap.xml"),
  };
}
