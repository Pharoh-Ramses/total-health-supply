import type { Metadata } from "next";
import { readSiteIndexing } from "@ths/site-routing";

import { absoluteUrl, getSiteUrl } from "@/lib/seo/site";

export const SITE_NAME = "Total Health Supply";

export const SITE_DEFAULT_TITLE =
  "Total Health Supply — Medical Supplies for Clinics & Care Facilities";

export const SITE_DEFAULT_DESCRIPTION =
  "Search and order medical supplies for clinics and care facilities. Fast SKU lookup across 68,000+ products with clear pricing and stock status.";

export const SITE_KEYWORDS = [
  "medical supplies",
  "clinic supplies",
  "surgical supplies",
  "medical wholesale",
  "wound care supplies",
  "PPE",
  "laboratory supplies",
  "urgent care supplies",
];

export const DEFAULT_SHARE_IMAGE = {
  url: "/opengraph-image",
  width: 1200,
  height: 630,
  alt: SITE_DEFAULT_TITLE,
} as const;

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
    images: [
      {
        url: DEFAULT_SHARE_IMAGE.url,
        width: DEFAULT_SHARE_IMAGE.width,
        height: DEFAULT_SHARE_IMAGE.height,
        alt: DEFAULT_SHARE_IMAGE.alt,
      },
    ],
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
    images: [DEFAULT_SHARE_IMAGE.url],
    ...overrides,
  };
}

function socialTitle(resolvedTitle: string): string {
  if (
    resolvedTitle === SITE_DEFAULT_TITLE ||
    resolvedTitle.endsWith(SITE_NAME) ||
    resolvedTitle.includes(` · ${SITE_NAME}`)
  ) {
    return resolvedTitle;
  }
  return `${resolvedTitle} · ${SITE_NAME}`;
}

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
  const resolvedSocialTitle = socialTitle(resolvedTitle);
  const resolvedNoIndex = noIndex || readSiteIndexing(process.env) === "private";
  const canonicalPath = path
    ? path.startsWith("/")
      ? path
      : `/${path}`
    : undefined;
  const pageUrl = canonicalPath ? absoluteUrl(canonicalPath) : undefined;
  const ogImage = image?.trim() || undefined;

  const openGraph = defaultOpenGraph({
    title: resolvedSocialTitle,
    description: resolvedDescription,
    ...(pageUrl
      ? { url: pageUrl }
      : resolvedNoIndex
        ? {}
        : { url: getSiteUrl() }),
    ...(ogImage
      ? {
          images: [
            {
              url: ogImage,
              width: 1200,
              height: 630,
              alt: resolvedSocialTitle,
            },
          ],
        }
      : {}),
  });

  // noIndex without path: do not advertise a page URL (avoids layout canonical
  // inheritance issues on private child routes like /account/*).
  if (!pageUrl && resolvedNoIndex) {
    delete openGraph.url;
  }

  return {
    title: { absolute: resolvedSocialTitle },
    description: resolvedDescription,
    alternates: canonicalPath
      ? { canonical: absoluteUrl(canonicalPath) }
      : undefined,
    openGraph,
    twitter: defaultTwitter({
      title: resolvedSocialTitle,
      description: resolvedDescription,
      ...(ogImage ? { images: [ogImage] } : {}),
    }),
    robots: resolvedNoIndex
      ? { index: false, follow: false, nocache: true, googleBot: { index: false, follow: false } }
      : {
          index: true,
          follow: true,
          googleBot: {
            index: true,
            follow: true,
            "max-image-preview": "large",
            "max-snippet": -1,
            "max-video-preview": -1,
          },
        },
  };
}
