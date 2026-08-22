import type { MetadataRoute } from "next";

import {
  getCategoriesWithProductCounts,
  getProductSitemapEntries as getCatalogProductSitemapEntries,
  countPublishedProductsForSitemap as countCatalogProducts,
} from "@/lib/catalog/queries";
import { getPracticeSolutionNav } from "@/lib/content/get-practice-solution";
import { defaultPracticeSolutionSlugs } from "@/lib/content/practice-solution-defaults";
import { absoluteUrl } from "@/lib/seo/site";

export const PRODUCTS_PER_SITEMAP = 10_000;

export const LEGAL_SITEMAP_PATHS = [
  "/privacy-policy",
  "/fulfillment-policy-page",
  "/credit-program-terms-and-conditions",
] as const;

export type SitemapEntry = MetadataRoute.Sitemap[number];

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
    const nav = getPracticeSolutionNav();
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
    const categories = await getCategoriesWithProductCounts();
    return categories.map((category) =>
      entry(`/categories/${category.slug}`, {
        changeFrequency: "weekly",
        priority: 0.7,
      }),
    );
  } catch (error) {
    warnSitemap("categories", error);
    return [];
  }
}

export async function getLegalSitemapEntries(): Promise<SitemapEntry[]> {
  return LEGAL_SITEMAP_PATHS.map((path) =>
    entry(path, { changeFrequency: "yearly", priority: 0.3 }),
  );
}

export async function countPublishedProductsForSitemap(): Promise<number> {
  try {
    return await countCatalogProducts();
  } catch (error) {
    warnSitemap("product-count", error);
    return 0;
  }
}

export async function getProductSitemapEntries(
  pageIndex: number,
): Promise<SitemapEntry[]> {
  if (pageIndex < 0) return [];

  try {
    const rows = await getCatalogProductSitemapEntries(
      pageIndex,
      PRODUCTS_PER_SITEMAP,
    );
    return rows.map((row) =>
      entry(`/products/${row.slug}`, {
        changeFrequency: "weekly",
        priority: 0.6,
      }),
    );
  } catch (error) {
    warnSitemap(`products page=${pageIndex}`, error);
    return [];
  }
}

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

  for (const item of getStaticSitemapEntries()) {
    if (!byUrl.has(item.url)) {
      byUrl.set(item.url, item);
    }
  }

  return Array.from(byUrl.values());
}
