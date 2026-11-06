import type { MetadataRoute } from "next";

import { readPublicTopologyKind, readSiteIndexing } from "@ths/site-routing";
import { shopRobotsPolicy } from "@/lib/seo/robots-policy";
import { getSiteUrl } from "@/lib/seo/site";
import { getRobotsSitemapUrls } from "@/lib/seo/sitemap-data";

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
 * Standalone keeps the public catalog policy. Composite shop robots stay closed:
 * marketing owns the public robots file, and a host check would ride the rewrite.
 */
export default async function robots(): Promise<MetadataRoute.Robots> {
  const topology = readPublicTopologyKind(process.env);
  const indexing = readSiteIndexing(process.env);
  const sitemap =
    indexing === "public" && topology === "standalone" ? await getRobotsSitemapUrls() : [];
  return shopRobotsPolicy({
    origin: getSiteUrl(),
    topology,
    indexing,
    authPaths: privateAuthPaths(),
    sitemapUrls: sitemap,
  });
}
