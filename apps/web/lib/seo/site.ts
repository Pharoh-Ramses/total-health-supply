import { getLinkOrigins } from "@/lib/link-origins";

export function getSiteUrl(): string {
  return getLinkOrigins().shop;
}

/** Absolute URL for a site path (path may be absolute or relative). */
export function absoluteUrl(path = "/"): string {
  const base = getSiteUrl();
  if (!path || path === "/") return base;
  if (path.startsWith("http://") || path.startsWith("https://")) return path;
  const normalized = path.startsWith("/") ? path : `/${path}`;
  return `${base}${normalized}`;
}
