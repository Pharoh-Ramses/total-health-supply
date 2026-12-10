import type {
  BrandItem,
  CategoryItem,
  ProductDetail,
  ProductListItem,
  ProductVariation,
  StockStatus,
} from "@/lib/catalog/types";

import { packagingFromDescription, verifiedSellingUnit } from "@/lib/catalog/packaging";

export type CatalogVariantRow = {
  skuId: string;
  sku: string;
  slug: string;
  label: string;
  wooCommerceId?: number;
  description: string | null;
  packaging: string | null;
  sellingUnit?: string;
  imageUrl: string | null;
  retailPrice: number;
  advertisedPrice: number;
  onHand: number;
  reserved: number;
  available: number;
  inStock: boolean;
};

export type CatalogRow = {
  skuId: string;
  sku: string;
  title: string;
  slug: string;
  description: string | null;
  packaging?: string | null;
  sellingUnit?: string;
  brand: string | null;
  distributionClass: "otc" | "provider_only" | "restricted" | "unclassified";
  imageUrl: string | null;
  retailPrice: number;
  advertisedPrice: number;
  available: number;
  categories?: Array<{ slug: string; title: string }>;
  productId?: string;
  variantCount?: number;
  minRetailPrice?: number;
  maxRetailPrice?: number;
  minAdvertisedPrice?: number;
  maxAdvertisedPrice?: number;
  selectedSkuId?: string;
  variants?: CatalogVariantRow[];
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
  const packaging = row.packaging ?? packagingFromDescription(row.description);
  const advertised = row.advertisedPrice;
  const regular = row.retailPrice;
  const variantCount = row.variants ? row.variants.length : (row.variantCount ?? 1);
  const isVariable = variantCount > 1;
  const minVariationPrice = isVariable
    ? (row.minAdvertisedPrice ?? row.minRetailPrice ?? advertised)
    : null;
  const maxVariationPrice = isVariable
    ? (row.maxAdvertisedPrice ?? row.maxRetailPrice ?? advertised)
    : null;

  return {
    _id: row.skuId,
    title: row.title,
    slug: row.slug,
    sku: row.sku,
    price: advertised,
    packaging,
    sellingUnit: isVariable
      ? null
      : (row.sellingUnit ??
        verifiedSellingUnit({
          sku: row.sku,
          packaging,
          description: row.description,
          title: row.title,
          slug: row.slug,
        })),
    regularPrice: regular,
    onSale: advertised < regular,
    stockStatus: stockStatusFromAvailability(row.available),
    productType: isVariable ? "variable" : "simple",
    variationCount: isVariable ? variantCount : 0,
    minVariationPrice,
    maxVariationPrice,
    primaryAttributeName: isVariable ? "Option" : null,
    imageUrl: row.imageUrl,
    imageAlt: row.title,
    distributionClass: row.distributionClass,
  };
}

export function mapCatalogDetail(row: CatalogRow): ProductDetail {
  const list = mapCatalogListItem(row);
  const categories = (row.categories ?? []).map((category) => ({
    _id: category.slug,
    title: category.title,
    slug: category.slug,
    productCount: 0,
  }));
  const brand = row.brand
    ? { _id: slugifyFacet(row.brand), title: row.brand }
    : null;

  if (row.variants && row.variants.length > 1) {
    const variations: ProductVariation[] = row.variants.map((variant, index) => ({
      wooCommerceId: variant.wooCommerceId ?? index + 1,
      skuId: variant.skuId,
      slug: variant.slug,
      sku: variant.sku,
      name: variant.label,
      descriptionHtml: descriptionHtml(variant.description),
      packaging: variant.packaging ?? packagingFromDescription(variant.description),
      sellingUnit:
        variant.sellingUnit ??
        verifiedSellingUnit({
          sku: variant.sku,
          packaging: variant.packaging ?? packagingFromDescription(variant.description),
          description: variant.description,
          title: row.title,
          slug: variant.slug,
          optionLabel: variant.label,
        }),
      attributes: [],
      price: variant.advertisedPrice,
      regularPrice: variant.retailPrice,
      salePrice:
        variant.advertisedPrice < variant.retailPrice
          ? variant.advertisedPrice
          : null,
      onSale: variant.advertisedPrice < variant.retailPrice,
      stockStatus: stockStatusFromAvailability(variant.available),
      manageStock: variant.available > 0,
      stockQuantity: variant.available,
      imageUrl: variant.imageUrl,
      imageAlt: variant.label ? `${row.title} — ${variant.label}` : row.title,
    }));
    const minPrice =
      row.minAdvertisedPrice ??
      Math.min(...row.variants.map((variant) => variant.advertisedPrice));
    const maxPrice =
      row.maxAdvertisedPrice ??
      Math.max(...row.variants.map((variant) => variant.advertisedPrice));

    return {
      ...list,
      productType: "variable",
      variationCount: variations.length,
      minVariationPrice: minPrice,
      maxVariationPrice: maxPrice,
      primaryAttributeName: "Option",
      selectedSkuId: row.selectedSkuId ?? null,
      shortDescriptionHtml: null,
      descriptionHtml: descriptionHtml(row.description),
      manageStock: row.available > 0,
      stockQuantity: row.available,
      weight: null,
      tags: [],
      attributes: [],
      variations,
      categories,
      brand,
    };
  }

  if (row.variants && row.variants.length === 1) {
    const single = row.variants[0]!;
    const rawDescription = single.description ?? row.description;
    return {
      ...list,
      _id: single.skuId,
      sku: single.sku,
      price: single.advertisedPrice,
      regularPrice: single.retailPrice,
      onSale: single.advertisedPrice < single.retailPrice,
      packaging:
        single.packaging ??
        row.packaging ??
        packagingFromDescription(rawDescription),
      sellingUnit:
        single.sellingUnit ??
        verifiedSellingUnit({
          sku: single.sku,
          packaging:
            single.packaging ?? row.packaging ?? packagingFromDescription(rawDescription),
          description: rawDescription,
          title: row.title,
          slug: single.slug ?? row.slug,
          optionLabel: single.label,
        }),
      imageUrl: single.imageUrl ?? row.imageUrl,
      productType: "simple",
      variationCount: 0,
      minVariationPrice: null,
      maxVariationPrice: null,
      primaryAttributeName: null,
      selectedSkuId: row.selectedSkuId ?? null,
      shortDescriptionHtml: null,
      descriptionHtml: descriptionHtml(rawDescription),
      manageStock: single.available > 0,
      stockQuantity: single.available,
      weight: null,
      tags: [],
      attributes: [],
      variations: [],
      categories,
      brand,
    };
  }

  return {
    ...list,
    productType: "simple",
    variationCount: 0,
    minVariationPrice: null,
    maxVariationPrice: null,
    primaryAttributeName: null,
    selectedSkuId: row.selectedSkuId ?? null,
    shortDescriptionHtml: null,
    descriptionHtml: descriptionHtml(row.description),
    manageStock: row.available > 0,
    stockQuantity: row.available,
    weight: null,
    tags: [],
    attributes: [],
    variations: [],
    categories,
    brand,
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
