import {
  defaultMarketingOrigin,
  defaultShopOrigin,
  readLinkOrigins,
  parseSiteOrigin,
  type LinkOrigins,
  type SiteOrigin,
} from "@ths/site-routing";

export { defaultMarketingOrigin, defaultShopOrigin };
export type Origin = SiteOrigin;
export type Origins = LinkOrigins;

export function readOrigin(raw: string | undefined, fallback: Origin): Origin {
  if (!raw?.trim()) return fallback;
  return parseSiteOrigin(raw, "origin");
}

export function currentOrigins(
  env: Record<string, string | undefined> = {
    NEXT_PUBLIC_MARKETING_URL: process.env.NEXT_PUBLIC_MARKETING_URL,
    NEXT_PUBLIC_SITE_URL: process.env.NEXT_PUBLIC_SITE_URL,
    NEXT_PUBLIC_SHOP_URL: process.env.NEXT_PUBLIC_SHOP_URL,
    NEXT_PUBLIC_THS_SITE_TOPOLOGY: process.env.NEXT_PUBLIC_THS_SITE_TOPOLOGY,
  },
): Origins {
  return readLinkOrigins(env, "marketing");
}

export function getMarketingOrigin(): Origin {
  return currentOrigins().marketing;
}

export function getShopOrigin(): Origin {
  return currentOrigins().shop;
}

export function marketingCanonical(
  path = "/",
  origin: Origin = getMarketingOrigin(),
): string {
  if (path.startsWith("http://") || path.startsWith("https://")) return path;
  const normalized = path.startsWith("/") ? path : `/${path}`;
  if (normalized === "/") return origin;
  return `${origin}${normalized}`;
}
