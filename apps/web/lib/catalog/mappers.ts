import type {
  BrandItem,
  CategoryItem,
  ProductDetail,
  ProductListItem,
  StockStatus,
} from "@/lib/catalog/types";

import { packagingFromDescription } from "@/lib/catalog/packaging";

type CatalogRow = {
  skuId: string;
  sku: string;
  title: string;
  slug: string;
  description: string | null;
  packaging?: string | null;
  brand: string | null;
  distributionClass: "otc" | "provider_only" | "unclassified";
  imageUrl: string | null;
  retailPrice: number;
  advertisedPrice: number;
  available: number;
  categories?: Array<{ slug: string; title: string }>;
};

export function slugifyFacet(value: string): string {
  return value
    .toLowerCase()
    .replace(/&/g, "and")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 80);
}

/**
 * THS display rule: every active catalog row is in stock and purchasable.
 * Warehouse and QuickBooks quantities stay on inventory levels. Inactive
 * listings never reach this mapper.
 */
export function stockStatusFromAvailability(available: number): StockStatus {
  void available;
  return "instock";
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function descriptionHtml(description: string | null): string | null {
  if (!description?.trim()) return null;
  if (/<[a-z][\s\S]*>/i.test(description)) return description;
  return `<p>${escapeHtml(description.trim())}</p>`;
}

export function mapCatalogListItem(row: CatalogRow): ProductListItem {
  const advertised = row.advertisedPrice;
  const regular = row.retailPrice;

  return {
    _id: row.skuId,
    title: row.title,
    slug: row.slug,
    sku: row.sku,
    price: advertised,
    packaging: row.packaging ?? packagingFromDescription(row.description),
    regularPrice: regular,
    onSale: advertised < regular,
    stockStatus: stockStatusFromAvailability(row.available),
    productType: "simple",
    variationCount: 0,
    minVariationPrice: null,
    maxVariationPrice: null,
    primaryAttributeName: null,
    imageUrl: row.imageUrl,
    imageAlt: row.title,
  };
}

export function mapCatalogDetail(row: CatalogRow): ProductDetail {
  const list = mapCatalogListItem(row);
  const html = descriptionHtml(row.description);
  const categories = (row.categories ?? []).map((category) => ({
    _id: category.slug,
    title: category.title,
    slug: category.slug,
    productCount: 0,
  }));

  return {
    ...list,
    shortDescriptionHtml: null,
    descriptionHtml: html,
    productType: "simple",
    manageStock: row.available > 0,
    stockQuantity: row.available,
    weight: null,
    tags: [],
    attributes: [],
    variations: [],
    categories,
    brand: row.brand
      ? { _id: slugifyFacet(row.brand), title: row.brand }
      : null,
  };
}

export function mapFacetBrand(facet: {
  slug: string;
  title: string;
  productCount: number;
}): BrandItem {
  return {
    _id: facet.slug,
    title: facet.title,
    slug: facet.slug,
    productCount: facet.productCount,
  };
}

export function mapFacetCategory(facet: {
  slug: string;
  title: string;
  productCount: number;
}): CategoryItem {
  return {
    _id: facet.slug,
    title: facet.title,
    slug: facet.slug,
    productCount: facet.productCount,
  };
}
