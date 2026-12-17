export type SiteOrigin = string & { readonly __brand: "SiteOrigin" };

export type SiteTopology =
  | { kind: "standalone" }
  | {
      kind: "composite";
      publicOrigin: SiteOrigin;
      publicHost: string;
      upstreamOrigin: SiteOrigin;
    };

export const SHOP_ASSET_PREFIX = "/shop-static";
export const SHOP_IMAGE_PATH = "/shop-static/_next/image";
export const SHOP_CATALOG_SITEMAP_PATH = "/shop-static/catalog/sitemap.xml";
export const SHOP_SITEMAP_INDEX_PATH = "/shop-static/sitemap-index.xml";

const TOPOLOGY_ENV = "THS_SITE_TOPOLOGY";
const PUBLIC_TOPOLOGY_ENV = "NEXT_PUBLIC_THS_SITE_TOPOLOGY";
const INDEXING_ENV = "THS_SITE_INDEXING";
const PUBLIC_ORIGIN_ENV = "NEXT_PUBLIC_SITE_URL";
const UPSTREAM_ORIGIN_ENV = "SHOP_UPSTREAM_ORIGIN";

export type PublicTopologyKind = "standalone" | "composite";
export type SiteIndexing = "private" | "public";

const shopPagePrefixes = [
  "/products",
  "/categories",
  "/search",
  "/cart",
  "/checkout",
  "/account",
  "/member",
  "/welcome",
  "/sign-in",
  "/sign-up",
  "/manage",
  "/__clerk",
  SHOP_ASSET_PREFIX,
] as const;

const shopApiPrefixes = ["/api/checkout"] as const;

const shopExactPaths = [
  "/api/search",
  "/api/contact",
  "/api/shipstation/webhook",
] as const;

const marketingReservedSlugs = [
  "api",
  "contact",
  "icon",
  "robots",
  "sitemap",
  "studio",
] as const;

export const marketingShopRedirects = [
  { source: "/shop", destination: "/products" },
  { source: "/shop/", destination: "/products" },
] as const;

export const defaultMarketingOrigin = parseSiteOrigin(
  "http://localhost:3002",
  "default marketing origin",
);
export const defaultShopOrigin = parseSiteOrigin(
  "http://localhost:3000",
  "default shop origin",
);

export const marketingPracticePages = [
  { slug: "peptides-iv-solutions", title: "Peptides & IV Solutions" },
  { slug: "urgent-care-solutions", title: "Urgent Care Solutions" },
  { slug: "medspa-solutions", title: "MedSPA Solutions" },
  { slug: "sud-solutions", title: "SUD Solutions" },
  {
    slug: "direct-primary-care-solutions",
    title: "Direct Primary Care Solutions",
  },
  { slug: "obgyn-solutions", title: "OBGYN Solutions" },
  { slug: "laboratory-solutions", title: "Laboratory Solutions" },
  { slug: "assisted-living-solutions", title: "Assisted Living Solutions" },
  { slug: "concierge-medical-solutions", title: "Concierge Medical Solutions" },
] as const;

export const marketingPolicyPages = [
  { slug: "privacy-policy", title: "Privacy Policy" },
  { slug: "fulfillment-policy-page", title: "Fulfillment & Return Policy" },
  {
    slug: "credit-program-terms-and-conditions",
    title: "Credit Program Terms and Conditions",
  },
] as const;

export const marketingCodePaths = [
  "/contact",
  "/request-a-quote",
  "/individual-supplies",
  "/credit-application",
  "/how-ordering-works",
  ...marketingPracticePages.map(({ slug }) => `/${slug}`),
  ...marketingPolicyPages.map(({ slug }) => `/${slug}`),
] as const;

export type AppName = "marketing" | "shop";

export type LinkOrigins = {
  marketing: SiteOrigin;
  shop: SiteOrigin;
};

export type ShopPathOwnership =
  | { owner: "marketing"; shopRequest: "redirect" }
  | { owner: "shop"; shopRequest: "render" };

export type EditorialRedirect = {
  source: string;
  destination: string;
  permanent: boolean;
};

const ownedPrefixes = [...shopPagePrefixes, ...shopApiPrefixes] as const;
const exactOwnedPaths = new Set<string>(shopExactPaths);

export function shopRewriteSources(): readonly string[] {
  const sources: string[] = [];
  for (const prefix of ownedPrefixes) {
    sources.push(prefix, `${prefix}/:path+`);
  }
  for (const exact of shopExactPaths) sources.push(exact);
  return sources;
}

export function isShopOwnedPathname(pathname: string): boolean {
  const path = normalizePathname(pathname);
  for (const prefix of ownedPrefixes) {
    if (path === prefix || path.startsWith(`${prefix}/`)) return true;
  }
  return exactOwnedPaths.has(path);
}

export function isMarketingCodePath(pathname: string): boolean {
  return (marketingCodePaths as readonly string[]).includes(
    normalizePathname(pathname),
  );
}

export function shopPathOwnership(pathname: string): ShopPathOwnership {
  if (isMarketingCodePath(pathname)) {
    return { owner: "marketing", shopRequest: "redirect" };
  }
  return { owner: "shop", shopRequest: "render" };
}

export function readLinkOrigins(
  env: Readonly<Record<string, string | undefined>>,
  app: AppName = "shop",
): LinkOrigins {
  const kind = readPublicTopologyKind(env);
  if (kind === "composite") {
    const publicOrigin = parseSiteOrigin(
      env.NEXT_PUBLIC_SITE_URL,
      "NEXT_PUBLIC_SITE_URL",
    );
    return { marketing: publicOrigin, shop: publicOrigin };
  }
  const marketing = optionalOrigin(
    env.NEXT_PUBLIC_MARKETING_URL,
    "NEXT_PUBLIC_MARKETING_URL",
  );
  const shop = optionalOrigin(env.NEXT_PUBLIC_SHOP_URL, "NEXT_PUBLIC_SHOP_URL");
  const site = optionalOrigin(env.NEXT_PUBLIC_SITE_URL, "NEXT_PUBLIC_SITE_URL");

  const marketingOrigin = marketing ?? (app === "marketing" ? site : null);
  const shopOrigin = shop ?? (app === "shop" ? site : null);
  const hasPublicOrigin = [marketingOrigin, shopOrigin].some(
    (origin) => origin && !isLoopbackOrigin(origin),
  );
  if (hasPublicOrigin || env.NODE_ENV === "production") {
    if (!marketingOrigin)
      throw new Error(
        "NEXT_PUBLIC_MARKETING_URL is required for standalone public sites.",
      );
    if (!shopOrigin)
      throw new Error(
        "NEXT_PUBLIC_SHOP_URL is required for standalone public sites.",
      );
  }
  const origins = {
    marketing: marketingOrigin ?? defaultMarketingOrigin,
    shop: shopOrigin ?? defaultShopOrigin,
  };
  if (origins.marketing === origins.shop) {
    throw new Error(
      "Standalone marketing and shop origins must differ. Use composite topology for one public origin.",
    );
  }
  return origins;
}

export function marketingHomeHref(origins: LinkOrigins): string {
  if (origins.marketing === origins.shop) return "/";
  return origins.marketing;
}

export function resolveShopHref(href: string, origins: LinkOrigins): string {
  const split = splitRelativeHref(href);
  if (!split) return href;
  const ownership = shopPathOwnership(split.path);
  if (ownership.shopRequest !== "redirect") return href;
  if (origins.marketing === origins.shop) return split.path + split.suffix;
  return `${origins.marketing}${split.path}${split.suffix}`;
}

export function shopEditorialRedirects(
  env: Readonly<Record<string, string | undefined>>,
): readonly EditorialRedirect[] {
  const origins = readLinkOrigins(env);
  const marketing = origins.marketing;
  const listen =
    optionalOrigin(env.SHOP_UPSTREAM_ORIGIN, "SHOP_UPSTREAM_ORIGIN") ??
    optionalOrigin(env.NEXT_PUBLIC_SHOP_URL, "NEXT_PUBLIC_SHOP_URL");
  if (listen && marketing === listen) return [];
  if (!listen && origins.shop === marketing) return [];
  const permanent = !isLoopbackOrigin(marketing);
  return marketingCodePaths.flatMap((path) => [
    { source: path, destination: `${marketing}${path}`, permanent },
    { source: `${path}/`, destination: `${marketing}${path}`, permanent },
  ]);
}

export function shouldHardNavigate(
  href: string,
  topology: "standalone" | "composite",
): boolean {
  if (
    href.startsWith("http://") ||
    href.startsWith("https://") ||
    href.startsWith("mailto:") ||
    href.startsWith("tel:")
  ) {
    return true;
  }
  if (topology !== "composite") return false;
  const path = href.split(/[?#]/, 1)[0] ?? href;
  return !isShopOwnedPathname(path);
}

export function readPublicTopologyKind(
  env: Readonly<Record<string, string | undefined>>,
): PublicTopologyKind {
  const raw =
    env[PUBLIC_TOPOLOGY_ENV]?.trim() || env[TOPOLOGY_ENV]?.trim() || "";
  if (raw === "" || raw === "standalone") return "standalone";
  if (raw === "composite") return "composite";
  throw new Error(`${PUBLIC_TOPOLOGY_ENV} must be standalone or composite.`);
}

export function readSiteIndexing(
  env: Readonly<Record<string, string | undefined>>,
): SiteIndexing {
  const raw = env[INDEXING_ENV]?.trim() ?? "";
  if (raw === "" || raw === "private") return "private";
  if (raw === "public") return "public";
  throw new Error(`${INDEXING_ENV} must be private or public.`);
}

export function shopOwnedAssetPath(
  file: string,
  topology: PublicTopologyKind,
): string {
  if (
    !file.startsWith("/") ||
    file.startsWith("//") ||
    file.includes("..") ||
    file.includes("\\") ||
    file.includes("?") ||
    file.includes("#")
  ) {
    throw new Error("Shop asset path must be a root-relative file path.");
  }
  switch (topology) {
    case "standalone":
      return file;
    case "composite":
      return `${SHOP_ASSET_PREFIX}${file}`;
    default: {
      const unreachable: never = topology;
      return unreachable;
    }
  }
}

export function readSiteTopology(
  env: Readonly<Record<string, string | undefined>>,
): SiteTopology {
  const mode = env[TOPOLOGY_ENV]?.trim() ?? "";
  if (mode === "" || mode === "standalone") return { kind: "standalone" };
  if (mode !== "composite") {
    throw new Error(`${TOPOLOGY_ENV} must be standalone or composite.`);
  }

  const publicOrigin = parseSiteOrigin(
    env[PUBLIC_ORIGIN_ENV],
    PUBLIC_ORIGIN_ENV,
  );
  const upstreamOrigin = parseSiteOrigin(
    env[UPSTREAM_ORIGIN_ENV],
    UPSTREAM_ORIGIN_ENV,
  );
  if (publicOrigin === upstreamOrigin) {
    throw new Error(
      "Composite upstream origin must differ from the public origin.",
    );
  }

  return {
    kind: "composite",
    publicOrigin,
    publicHost: new URL(publicOrigin).host,
    upstreamOrigin,
  };
}

export const reservedCmsSlugs: readonly string[] = uniqueSlugs([
  ...ownedPrefixes.map(firstSegment),
  ...shopExactPaths.map(firstSegment),
  "shop",
  "product",
  "product-category",
  "my-account",
  ...marketingReservedSlugs,
]);

function uniqueSlugs(values: readonly string[]): readonly string[] {
  const seen = new Set<string>();
  const slugs: string[] = [];
  for (const value of values) {
    if (!value || seen.has(value)) continue;
    seen.add(value);
    slugs.push(value);
  }
  return slugs;
}

function firstSegment(path: string): string {
  return path.split("/").filter(Boolean)[0] ?? "";
}

function optionalOrigin(
  raw: string | undefined,
  name: string,
): SiteOrigin | null {
  if (!raw?.trim()) return null;
  return parseSiteOrigin(raw, name);
}

function isLoopbackOrigin(origin: SiteOrigin): boolean {
  const hostname = new URL(origin).hostname;
  return (
    hostname === "localhost" || hostname === "127.0.0.1" || hostname === "[::1]"
  );
}

function splitRelativeHref(
  href: string,
): { path: string; suffix: string } | null {
  if (
    href.startsWith("#") ||
    href.startsWith("mailto:") ||
    href.startsWith("tel:") ||
    href.startsWith("http://") ||
    href.startsWith("https://")
  ) {
    return null;
  }
  const suffixStart = href.search(/[?#]/);
  const rawPath = suffixStart === -1 ? href : href.slice(0, suffixStart);
  const suffix = suffixStart === -1 ? "" : href.slice(suffixStart);
  if (!rawPath.startsWith("/") || rawPath.startsWith("//")) return null;
  return { path: normalizePathname(rawPath), suffix };
}

function normalizePathname(pathname: string): string {
  const withSlash = pathname.startsWith("/") ? pathname : `/${pathname}`;
  if (withSlash.length > 1 && withSlash.endsWith("/")) {
    return withSlash.replace(/\/+$/, "");
  }
  return withSlash === "" ? "/" : withSlash;
}

export function parseSiteOrigin(
  raw: string | undefined,
  name: string,
): SiteOrigin {
  const trimmed = raw?.trim() ?? "";
  if (!isSiteOrigin(trimmed)) {
    throw new Error(
      `${name} must be an origin with no path, query, fragment, or credentials. Use HTTPS outside loopback.`,
    );
  }
  return trimmed;
}

function isSiteOrigin(value: string): value is SiteOrigin {
  if (!value) return false;
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    return false;
  }
  if (url.origin !== value) return false;
  if (url.username !== "" || url.password !== "") return false;
  if (url.protocol !== "http:" && url.protocol !== "https:") return false;
  const loopback =
    url.hostname === "localhost" ||
    url.hostname === "127.0.0.1" ||
    url.hostname === "[::1]";
  return loopback || url.protocol === "https:";
}
