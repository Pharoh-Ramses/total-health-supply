import type { MetadataRoute } from "next";

import {
  getCategoriesWithProductCounts,
  getProductSitemapEntries as getCatalogProductSitemapEntries,
  countPublishedProductsForSitemap as countCatalogProducts,
} from "@/lib/catalog/queries";
import { getPracticeSolutionNav } from "@/lib/content/get-practice-solution";
import { defaultPracticeSolutionSlugs } from "@/lib/content/practice-solution-defaults";
import { SHOP_CATALOG_SITEMAP_PATH } from "@ths/site-routing";
import { absoluteUrl } from "@/lib/seo/site";

export const PRODUCTS_PER_SITEMAP = 4_000;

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

export function escapeSitemapXml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&apos;");
}

export function renderSitemapIndex(locations: readonly string[]): string {
  const body = locations
    .map((location) => `  <sitemap><loc>${escapeSitemapXml(location)}</loc></sitemap>`)
    .join("\n");
  return `<?xml version="1.0" encoding="UTF-8"?>\n<sitemapindex xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${body}\n</sitemapindex>\n`;
}

export function productShardLocations(shardCount: number): string[] {
  if (!Number.isInteger(shardCount) || shardCount <= 0) return [];
  return Array.from({ length: shardCount }, (_, id) => absoluteUrl(`/products/sitemap/${id}.xml`));
}

export async function getCatalogSitemapEntries(): Promise<SitemapEntry[]> {
  const now = new Date();
  const categories = await getCategorySitemapEntries();
  return [
    entry("/products", { changeFrequency: "daily", priority: 0.9, lastModified: now }),
    entry("/categories", { changeFrequency: "weekly", priority: 0.8, lastModified: now }),
    ...categories,
  ];
}

export async function catalogSitemapIndexLocations(): Promise<string[]> {
  const productCount = await countPublishedProductsForSitemap();
  const shardCount = productCount > 0 ? Math.ceil(productCount / PRODUCTS_PER_SITEMAP) : 0;
  return [absoluteUrl(SHOP_CATALOG_SITEMAP_PATH), ...productShardLocations(shardCount)];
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

/**
 * Absolute sitemap URLs advertised in robots.txt.
 * Core urlset is `/sitemap.xml`; product shards are `/products/sitemap/[id].xml`.
 */
export async function getRobotsSitemapUrls(): Promise<string[]> {
  const urls = [absoluteUrl("/sitemap.xml")];

  try {
    const productCount = await countPublishedProductsForSitemap();
    if (productCount <= 0) return urls;

    const shardCount = Math.ceil(productCount / PRODUCTS_PER_SITEMAP);
    for (let id = 0; id < shardCount; id += 1) {
      urls.push(absoluteUrl(`/products/sitemap/${id}.xml`));
    }
  } catch (error) {
    warnSitemap("robots-sitemap-urls", error);
  }

  return urls;
}

export async function getIndexSitemapEntries(): Promise<SitemapEntry[]> {
  const now = new Date();
  const [practices, legal, categories] = await Promise.all([
    getPracticeSitemapEntries(),
    getLegalSitemapEntries(),
    getCategorySitemapEntries(),
  ]);

  const staticCore = [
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
