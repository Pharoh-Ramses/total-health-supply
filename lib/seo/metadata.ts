import type { Metadata } from "next";

import { absoluteUrl, getSiteUrl } from "@/lib/seo/site";

export const SITE_NAME = "Total Health Supply";

export const SITE_DEFAULT_TITLE =
  "Total Health Supply — Medical Supplies for Clinics & Care Facilities";

export const SITE_DEFAULT_DESCRIPTION =
  "Search and order medical supplies for clinics and care facilities. Fast SKU lookup across 68,000+ products with clear pricing and stock status.";

export type BuildPageMetadataInput = {
  title?: string;
  description?: string | null;
  /** Site-relative path used for canonical and Open Graph URL (e.g. `/products/foo`). */
  path?: string;
  image?: string | null;
  noIndex?: boolean;
};

export function defaultOpenGraph(
  overrides: NonNullable<Metadata["openGraph"]> = {},
): NonNullable<Metadata["openGraph"]> {
  return {
    type: "website",
    locale: "en_US",
    siteName: SITE_NAME,
    title: SITE_DEFAULT_TITLE,
    description: SITE_DEFAULT_DESCRIPTION,
    url: getSiteUrl(),
    ...overrides,
  };
}

export function defaultTwitter(
  overrides: NonNullable<Metadata["twitter"]> = {},
): NonNullable<Metadata["twitter"]> {
  return {
    card: "summary_large_image",
    title: SITE_DEFAULT_TITLE,
    description: SITE_DEFAULT_DESCRIPTION,
    ...overrides,
  };
}

/**
 * Shared page metadata builder for route-level generateMetadata / exports.
 * Per-product rich fields are wired in a later PR; this covers title/description/OG basics.
 */
export function buildPageMetadata({
  title,
  description,
  path,
  image,
  noIndex = false,
}: BuildPageMetadataInput = {}): Metadata {
  const resolvedTitle = title?.trim() || SITE_DEFAULT_TITLE;
  const resolvedDescription =
    description?.trim() || SITE_DEFAULT_DESCRIPTION;
  const canonicalPath = path
    ? path.startsWith("/")
      ? path
      : `/${path}`
    : undefined;
  const pageUrl = canonicalPath ? absoluteUrl(canonicalPath) : getSiteUrl();
  const ogImage = image?.trim() || undefined;

  return {
    title: resolvedTitle,
    description: resolvedDescription,
    alternates: canonicalPath ? { canonical: canonicalPath } : undefined,
    openGraph: defaultOpenGraph({
      title: resolvedTitle,
      description: resolvedDescription,
      url: pageUrl,
      ...(ogImage ? { images: [{ url: ogImage }] } : {}),
    }),
    twitter: defaultTwitter({
      title: resolvedTitle,
      description: resolvedDescription,
      ...(ogImage ? { images: [ogImage] } : {}),
    }),
    robots: noIndex
      ? { index: false, follow: false }
      : { index: true, follow: true },
  };
}
