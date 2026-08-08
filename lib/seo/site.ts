const DEFAULT_SITE_URL = "https://totalhealth.supply";

/**
 * Canonical public origin for SEO (sitemap, robots, metadataBase, JSON-LD).
 * Prefer NEXT_PUBLIC_SITE_URL; strip trailing slash.
 */
export function getSiteUrl(): string {
  const raw = process.env.NEXT_PUBLIC_SITE_URL?.trim();
  if (!raw) return DEFAULT_SITE_URL;

  try {
    const url = new URL(raw);
    return url.origin;
  } catch {
    return DEFAULT_SITE_URL;
  }
}

/** Absolute URL for a site path (path may be absolute or relative). */
export function absoluteUrl(path = "/"): string {
  const base = getSiteUrl();
  if (!path || path === "/") return base;
  if (path.startsWith("http://") || path.startsWith("https://")) return path;
  const normalized = path.startsWith("/") ? path : `/${path}`;
  return `${base}${normalized}`;
}
