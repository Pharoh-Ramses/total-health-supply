import type { MetadataRoute } from "next";

import { getSiteUrl } from "@/lib/seo/site";
import { getRobotsSitemapUrls } from "@/lib/seo/sitemap-data";

const PRIVATE_PATHS = [
  "/admin",
  "/manage",
  "/api/",
  "/account",
  "/checkout",
  "/cart",
];

const AI_CRAWLERS = [
  "GPTBot",
  "ChatGPT-User",
  "ClaudeBot",
  "PerplexityBot",
  "Google-Extended",
  "Applebot-Extended",
  "CCBot",
  "anthropic-ai",
];

function pathFromPublicUrl(value: string | undefined): string | null {
  if (!value) return null;
  if (value.startsWith("/")) {
    return value.split("?")[0] || null;
  }
  try {
    const pathname = new URL(value).pathname;
    return pathname && pathname !== "/" ? pathname : null;
  } catch {
    return null;
  }
}

function privateAuthPaths(): string[] {
  return [
    pathFromPublicUrl(process.env.NEXT_PUBLIC_CLERK_SIGN_IN_URL),
    pathFromPublicUrl(process.env.NEXT_PUBLIC_CLERK_SIGN_UP_URL),
  ].filter((path): path is string => Boolean(path));
}

/**
 * Allow public catalog crawls (including AI answer engines); keep admin, APIs,
 * account, checkout, and auth routes private. Prefix form covers trailing-slash
 * variants.
 */
export default async function robots(): Promise<MetadataRoute.Robots> {
  const disallow = [...PRIVATE_PATHS, ...privateAuthPaths()];
  const sitemap = await getRobotsSitemapUrls();

  return {
    rules: [
      {
        userAgent: "*",
        allow: "/",
        disallow,
      },
      {
        userAgent: AI_CRAWLERS,
        allow: "/",
        disallow,
      },
    ],
    sitemap,
    host: getSiteUrl(),
  };
}
