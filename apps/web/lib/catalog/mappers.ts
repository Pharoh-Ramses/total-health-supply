import type {
  BrandItem,
  CategoryItem,
  ProductDetail,
  ProductListItem,
  StockStatus,
} from "@/lib/catalog/types";

type CatalogRow = {
  skuId: string;
  sku: string;
  title: string;
  slug: string;
  description: string | null;
  brand: string | null;
  distributionClass: "otc" | "provider_only" | "unclassified";
  imageUrl: string | null;
  retailPrice: number;
  advertisedPrice: number;
  available: number;
};

export function slugifyFacet(value: string): string {
  return value
    .toLowerCase()
    .replace(/&/g, "and")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 80);
}

export function stockStatusFromAvailability(available: number): StockStatus {
  return available > 0 ? "instock" : "outofstock";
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
  const category = categoryFromDistribution(row.distributionClass);
  const html = descriptionHtml(row.description);

  return {
    ...list,
    shortDescriptionHtml: html,
    descriptionHtml: html,
    productType: "simple",
    manageStock: true,
    stockQuantity: row.available,
    weight: null,
    tags: [],
    attributes: [],
    variations: [],
    categories: category ? [category] : [],
    brand: row.brand
      ? { _id: slugifyFacet(row.brand), title: row.brand }
      : null,
  };
}

export function categoryFromDistribution(
  distributionClass: CatalogRow["distributionClass"],
): CategoryItem | null {
  if (distributionClass === "otc") {
    return {
      _id: "otc",
      title: "Over-the-counter",
      slug: "otc",
      productCount: 0,
    };
  }
  if (distributionClass === "provider_only") {
    return {
      _id: "provider-only",
      title: "Provider-only",
      slug: "provider-only",
      productCount: 0,
    };
  }
  return null;
}

export function categoryDescription(slug: string): string | null {
  if (slug === "otc") {
    return "Marketplace-eligible OTC supplies for clinics and care teams.";
  }
  if (slug === "provider-only") {
    return "Provider-only products. Not listed on consumer marketplaces.";
  }
  return null;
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
