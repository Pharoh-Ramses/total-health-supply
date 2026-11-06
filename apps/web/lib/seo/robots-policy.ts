import type { MetadataRoute } from "next";

import type { PublicTopologyKind, SiteIndexing } from "@ths/site-routing";

const PRIVATE_PATHS = [
  "/admin",
  "/manage",
  "/member",
  "/api/",
  "/__clerk",
  "/account",
  "/checkout",
  "/cart",
] as const;

const AI_CRAWLERS = [
  "GPTBot",
  "ChatGPT-User",
  "ClaudeBot",
  "PerplexityBot",
  "Google-Extended",
  "Applebot-Extended",
  "CCBot",
  "anthropic-ai",
] as const;

export function shopRobotsPolicy(input: {
  origin: string;
  topology: PublicTopologyKind;
  indexing: SiteIndexing;
  authPaths: readonly string[];
  sitemapUrls: readonly string[];
}): MetadataRoute.Robots {
  if (input.indexing === "private" || input.topology === "composite") {
    return {
      rules: { userAgent: "*", disallow: "/" },
      host: input.origin,
    };
  }
  const disallow = [...PRIVATE_PATHS, ...input.authPaths];
  return {
    rules: [
      { userAgent: "*", allow: "/", disallow },
      { userAgent: [...AI_CRAWLERS], allow: "/", disallow },
    ],
    sitemap: [...input.sitemapUrls],
    host: input.origin,
  };
}
