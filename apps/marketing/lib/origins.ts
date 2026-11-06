export type Origin = string & { readonly __brand: "Origin" };

const DEFAULT_MARKETING_ORIGIN = "http://localhost:3002";
const DEFAULT_SHOP_ORIGIN = "http://localhost:3000";

export type Origins = {
  marketing: Origin;
  shop: Origin;
};

export function isOrigin(value: string): value is Origin {
  try {
    return new URL(value).origin === value;
  } catch {
    return false;
  }
}

function requiredOrigin(value: string): Origin {
  if (isOrigin(value)) return value;
  throw new Error("Default origin is not a valid origin.");
}

export const defaultMarketingOrigin = requiredOrigin(DEFAULT_MARKETING_ORIGIN);
export const defaultShopOrigin = requiredOrigin(DEFAULT_SHOP_ORIGIN);

export function readOrigin(
  raw: string | undefined,
  fallback: Origin,
): Origin {
  const trimmed = raw?.trim();
  if (!trimmed) return fallback;
  try {
    const origin = new URL(trimmed).origin;
    if (isOrigin(origin)) return origin;
  } catch {
    return fallback;
  }
  return fallback;
}

export function currentOrigins(
  env: Record<string, string | undefined> = {
    NEXT_PUBLIC_MARKETING_URL: process.env.NEXT_PUBLIC_MARKETING_URL,
    NEXT_PUBLIC_SITE_URL: process.env.NEXT_PUBLIC_SITE_URL,
    NEXT_PUBLIC_SHOP_URL: process.env.NEXT_PUBLIC_SHOP_URL,
  },
): Origins {
  const marketing = readOrigin(
    env.NEXT_PUBLIC_MARKETING_URL ?? env.NEXT_PUBLIC_SITE_URL,
    defaultMarketingOrigin,
  );
  const shop = readOrigin(env.NEXT_PUBLIC_SHOP_URL, defaultShopOrigin);
  return { marketing, shop };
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
