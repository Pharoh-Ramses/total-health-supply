import {
  currentOrigins,
  type Origin,
  type Origins,
} from "@/lib/origins";

const SHOP_PREFIXES = [
  "/products",
  "/categories",
  "/search",
  "/cart",
  "/checkout",
  "/account",
  "/sign-in",
  "/sign-up",
  "/manage",
] as const;

export type ResolvedHref = {
  kind: "marketing" | "shop" | "external" | "hash";
  href: string;
};

export type ShopDestination =
  | { kind: "catalog" }
  | { kind: "categories" }
  | { kind: "cart" }
  | { kind: "sign-in" }
  | { kind: "sign-up" }
  | { kind: "account" }
  | { kind: "account-section"; section: "orders" | "buy-again" | "addresses" | "settings" }
  | { kind: "product"; slug: string }
  | { kind: "search"; query: string };

export function shopSearchHref(query: string, shopOrigin: Origin): string {
  return `${shopOrigin}/search?q=${encodeURIComponent(query)}`;
}

export function shopProductHref(slug: string, shopOrigin: Origin): string {
  return `${shopOrigin}/products/${encodeURIComponent(slug)}`;
}

export function shopHref(destination: ShopDestination, shopOrigin: Origin): string {
  switch (destination.kind) {
    case "catalog":
      return `${shopOrigin}/products`;
    case "categories":
      return `${shopOrigin}/categories`;
    case "cart":
      return `${shopOrigin}/cart`;
    case "sign-in":
      return `${shopOrigin}/sign-in`;
    case "sign-up":
      return `${shopOrigin}/sign-up`;
    case "account":
      return `${shopOrigin}/account`;
    case "account-section":
      return `${shopOrigin}/account/${destination.section}`;
    case "product":
      return shopProductHref(destination.slug, shopOrigin);
    case "search":
      return shopSearchHref(destination.query, shopOrigin);
    default: {
      const exhaustive: never = destination;
      return exhaustive;
    }
  }
}

function isShopPathname(pathname: string): boolean {
  return SHOP_PREFIXES.some(
    (prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`),
  );
}

function classifyPath(url: URL, origins: Origins): ResolvedHref {
  const pathname = url.pathname.replace(/\/+$/, "") || "/";
  const suffix = `${url.search}${url.hash}`;

  if (pathname === "/search") {
    const query = url.searchParams.get("q");
    if (query == null) {
      return { kind: "shop", href: `${origins.shop}/search${url.hash}` };
    }
    return { kind: "shop", href: shopSearchHref(query, origins.shop) };
  }

  if (pathname.startsWith("/products/")) {
    const slug = decodeURIComponent(pathname.slice("/products/".length));
    return { kind: "shop", href: shopProductHref(slug, origins.shop) };
  }

  if (isShopPathname(pathname)) {
    return { kind: "shop", href: `${origins.shop}${pathname}${suffix}` };
  }

  return { kind: "marketing", href: `${pathname}${suffix}` };
}

export function resolvePublicHref(
  href: string,
  origins: Origins = currentOrigins(),
): ResolvedHref {
  const trimmed = href.trim();
  if (!trimmed) return { kind: "marketing", href: "/" };
  if (trimmed.startsWith("#")) return { kind: "hash", href: trimmed };
  if (trimmed.startsWith("mailto:") || trimmed.startsWith("tel:")) {
    return { kind: "external", href: trimmed };
  }

  if (trimmed.startsWith("http://") || trimmed.startsWith("https://")) {
    const url = new URL(trimmed);
    if (url.origin === origins.marketing || url.origin === origins.shop) {
      return classifyPath(url, origins);
    }
    return { kind: "external", href: trimmed };
  }

  const url = new URL(trimmed, origins.marketing);
  return classifyPath(url, origins);
}
