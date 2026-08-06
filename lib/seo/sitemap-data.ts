import type { MetadataRoute } from "next";
import type { Where } from "payload";

import { getPayloadClient } from "@/lib/payload/client";
import { getPracticeSolutionNav } from "@/lib/payload/get-practice-solution";
import { defaultPracticeSolutionSlugs } from "@/lib/payload/practice-solution-defaults";
import {
  getProductsCount,
  publishedProductWhere,
} from "@/lib/payload/queries";
import { absoluteUrl } from "@/lib/seo/site";

/**
 * Product URLs per sitemap shard. Kept well under Google’s 50k limit so each
 * Payload `find` stays within serverless/DB timeout budgets (~68k catalog → ~7 shards).
 */
export const PRODUCTS_PER_SITEMAP = 10_000;

/** Known legal page slugs (matches content/legal + footer links). */
export const LEGAL_SITEMAP_PATHS = [
  "/privacy-policy",
  "/fulfillment-policy-page",
  "/credit-program-terms-and-conditions",
] as const;

export type SitemapEntry = MetadataRoute.Sitemap[number];

/**
 * Sitemap product filter: storefront-visible catalog, exclude out-of-stock.
 * Aligns count + product page queries so generateSitemaps page math stays accurate.
 */
export function sitemapProductWhere(): Where {
  return publishedProductWhere([
    { stockStatus: { not_equals: "outofstock" } },
  ]);
}

function warnSitemap(scope: string, error: unknown): void {
  console.warn(`[seo/sitemap] ${scope} failed`, error);
}

function entry(
  path: string,
  options: Omit<SitemapEntry, "url"> = {},
): SitemapEntry {
  return {
    url: absoluteUrl(path),
    changeFrequency: options.changeFrequency,
    priority: options.priority,
    lastModified: options.lastModified,
  };
}

function practiceEntriesFromSlugs(slugs: string[]): SitemapEntry[] {
  return slugs.map((slug) =>
    entry(`/${slug}`, {
      changeFrequency: "monthly",
      priority: 0.7,
    }),
  );
}

/** Always-available public routes that do not require the CMS. */
export function getStaticSitemapEntries(): SitemapEntry[] {
  const now = new Date();

  const core: SitemapEntry[] = [
    entry("/", { changeFrequency: "daily", priority: 1, lastModified: now }),
    entry("/products", {
      changeFrequency: "daily",
      priority: 0.9,
      lastModified: now,
    }),
    entry("/categories", {
      changeFrequency: "weekly",
      priority: 0.8,
      lastModified: now,
    }),
    entry("/contact", {
      changeFrequency: "monthly",
      priority: 0.6,
      lastModified: now,
    }),
  ];

  const legal = LEGAL_SITEMAP_PATHS.map((path) =>
    entry(path, {
      changeFrequency: "yearly",
      priority: 0.3,
      lastModified: now,
    }),
  );

  const practiceFallback = practiceEntriesFromSlugs(
    defaultPracticeSolutionSlugs,
  ).map((item) => ({ ...item, lastModified: now }));

  return [...core, ...legal, ...practiceFallback];
}

export async function getPracticeSitemapEntries(): Promise<SitemapEntry[]> {
  try {
    const nav = await getPracticeSolutionNav();
    if (nav.length === 0) {
      return practiceEntriesFromSlugs(defaultPracticeSolutionSlugs);
    }

    return nav.map((item) =>
      entry(`/${item.slug}`, {
        changeFrequency: "monthly",
        priority: 0.7,
      }),
    );
  } catch (error) {
    warnSitemap("practice-solutions", error);
    return practiceEntriesFromSlugs(defaultPracticeSolutionSlugs);
  }
}

export async function getCategorySitemapEntries(): Promise<SitemapEntry[]> {
  try {
    const payload = await getPayloadClient();
    const result = await payload.find({
      collection: "product-categories",
      depth: 0,
      limit: 5000,
      overrideAccess: true,
      pagination: false,
      select: {
        slug: true,
        updatedAt: true,
      },
      sort: "title",
      where: { slug: { exists: true } },
    });

    return result.docs.flatMap((doc) => {
      const slug =
        typeof doc.slug === "string" && doc.slug.length > 0 ? doc.slug : null;
      if (!slug) return [];

      return [
        entry(`/categories/${slug}`, {
          changeFrequency: "weekly",
          priority: 0.7,
          lastModified:
            typeof doc.updatedAt === "string"
              ? new Date(doc.updatedAt)
              : undefined,
        }),
      ];
    });
  } catch (error) {
    warnSitemap("categories", error);
    return [];
  }
}

export async function getLegalSitemapEntries(): Promise<SitemapEntry[]> {
  try {
    const payload = await getPayloadClient();
    const result = await payload.find({
      collection: "legal-pages",
      depth: 0,
      limit: 100,
      overrideAccess: true,
      pagination: false,
      select: {
        slug: true,
        updatedAt: true,
      },
      where: { slug: { exists: true } },
    });

    if (result.docs.length === 0) {
      return LEGAL_SITEMAP_PATHS.map((path) =>
        entry(path, { changeFrequency: "yearly", priority: 0.3 }),
      );
    }

    return result.docs.flatMap((doc) => {
      const slug =
        typeof doc.slug === "string" && doc.slug.length > 0 ? doc.slug : null;
      if (!slug) return [];

      return [
        entry(`/${slug}`, {
          changeFrequency: "yearly",
          priority: 0.3,
          lastModified:
            typeof doc.updatedAt === "string"
              ? new Date(doc.updatedAt)
              : undefined,
        }),
      ];
    });
  } catch (error) {
    warnSitemap("legal-pages", error);
    return LEGAL_SITEMAP_PATHS.map((path) =>
      entry(path, { changeFrequency: "yearly", priority: 0.3 }),
    );
  }
}

export async function countPublishedProductsForSitemap(): Promise<number> {
  try {
    return await getProductsCount(sitemapProductWhere());
  } catch (error) {
    warnSitemap("product-count", error);
    return 0;
  }
}

/**
 * Product URLs for one sitemap page (0-indexed).
 * Publish + catalog-visible, excluding out-of-stock SKUs.
 */
export async function getProductSitemapEntries(
  pageIndex: number,
): Promise<SitemapEntry[]> {
  if (pageIndex < 0) return [];

  try {
    const payload = await getPayloadClient();
    const result = await payload.find({
      collection: "products",
      depth: 0,
      limit: PRODUCTS_PER_SITEMAP,
      page: pageIndex + 1,
      overrideAccess: true,
      select: {
        slug: true,
        updatedAt: true,
      },
      sort: "slug",
      where: sitemapProductWhere(),
    });

    return result.docs.flatMap((doc) => {
      const slug =
        typeof doc.slug === "string" && doc.slug.length > 0 ? doc.slug : null;
      if (!slug) return [];

      return [
        entry(`/products/${slug}`, {
          changeFrequency: "weekly",
          priority: 0.6,
          lastModified:
            typeof doc.updatedAt === "string"
              ? new Date(doc.updatedAt)
              : undefined,
        }),
      ];
    });
  } catch (error) {
    warnSitemap(`products page=${pageIndex}`, error);
    return [];
  }
}

/**
 * Sitemap id 0: static + practices + legal + categories (no product detail URLs).
 * Dedupes practice/legal when CMS and static lists overlap.
 */
export async function getIndexSitemapEntries(): Promise<SitemapEntry[]> {
  const [practices, legal, categories] = await Promise.all([
    getPracticeSitemapEntries(),
    getLegalSitemapEntries(),
    getCategorySitemapEntries(),
  ]);

  const staticCore = [
    entry("/", { changeFrequency: "daily", priority: 1 }),
    entry("/products", { changeFrequency: "daily", priority: 0.9 }),
    entry("/categories", { changeFrequency: "weekly", priority: 0.8 }),
    entry("/contact", { changeFrequency: "monthly", priority: 0.6 }),
  ];

  const byUrl = new Map<string, SitemapEntry>();
  for (const item of [...staticCore, ...practices, ...legal, ...categories]) {
    byUrl.set(item.url, item);
  }

  // Ensure known legal + practice fallbacks remain if CMS returned nothing useful.
  for (const item of getStaticSitemapEntries()) {
    if (!byUrl.has(item.url)) {
      byUrl.set(item.url, item);
    }
  }

  return Array.from(byUrl.values());
}
