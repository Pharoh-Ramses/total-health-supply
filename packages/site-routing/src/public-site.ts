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
  const raw = env[PUBLIC_TOPOLOGY_ENV]?.trim() || env[TOPOLOGY_ENV]?.trim() || "";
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

export function shopOwnedAssetPath(file: string, topology: PublicTopologyKind): string {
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

  const publicOrigin = requiredOrigin(env[PUBLIC_ORIGIN_ENV], PUBLIC_ORIGIN_ENV);
  const upstreamOrigin = requiredOrigin(env[UPSTREAM_ORIGIN_ENV], UPSTREAM_ORIGIN_ENV);
  if (publicOrigin === upstreamOrigin) {
    throw new Error("Composite upstream origin must differ from the public origin.");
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

function normalizePathname(pathname: string): string {
  const withSlash = pathname.startsWith("/") ? pathname : `/${pathname}`;
  if (withSlash.length > 1 && withSlash.endsWith("/")) {
    return withSlash.replace(/\/+$/, "");
  }
  return withSlash === "" ? "/" : withSlash;
}

function requiredOrigin(raw: string | undefined, name: string): SiteOrigin {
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
    url.hostname === "::1";
  return loopback || url.protocol === "https:";
}
