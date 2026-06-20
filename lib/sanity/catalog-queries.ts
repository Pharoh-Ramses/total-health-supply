import type { CatalogSort } from "@/lib/catalog-params";
import type { ProductListItem } from "@/lib/sanity/types";
import { client } from "@/sanity/lib/client";

const productFields = /* groq */ `
  _id,
  title,
  "slug": slug.current,
  sku,
  price,
  regularPrice,
  onSale,
  stockStatus,
  productType,
  "variationCount": count(variations),
  "minVariationPrice": math::min(variations[].price),
  "maxVariationPrice": math::max(variations[].price),
  "primaryAttributeName": attributes[usedForVariations == true][0].name,
  "imageUrl": coalesce(
    images[0].image.asset->url,
    images[0].sourceUrl
  ),
  "imageAlt": coalesce(images[0].alt, images[0].name, title)
`;

const FILTER_BASE = /* groq */ `
  *[
    _type == "product" &&
    status == "publish" &&
    catalogVisibility in ["visible", "catalog", "search"] &&
    ($categoryCount == 0 || count(categories[@._ref in $categoryIds]) > 0) &&
    ($brandCount == 0 || brand._ref in $brandIds) &&
    (!defined($stockStatus) || stockStatus == $stockStatus)
  ]
`;

const SORT_ORDERS: Record<CatalogSort, string> = {
  "title-asc": "title asc",
  "title-desc": "title desc",
  "price-asc":
    "coalesce(price, math::min(variations[].price)) asc, title asc",
  "price-desc":
    "coalesce(price, math::min(variations[].price)) desc, title asc",
};

export type CatalogFilterIds = {
  categoryIds: string[];
  brandIds: string[];
  stockStatus: string | null;
};

function buildPageQuery(sort: CatalogSort): string {
  return `${FILTER_BASE} | order(${SORT_ORDERS[sort]})[$start...$end] {${productFields}}`;
}

const filteredProductsCountQuery = `${FILTER_BASE}`;

export async function fetchFilteredProductsPage(
  filterIds: CatalogFilterIds,
  sort: CatalogSort,
  start: number,
  end: number,
): Promise<ProductListItem[]> {
  return client.fetch<ProductListItem[]>(buildPageQuery(sort), {
    categoryCount: filterIds.categoryIds.length,
    categoryIds: filterIds.categoryIds,
    brandCount: filterIds.brandIds.length,
    brandIds: filterIds.brandIds,
    stockStatus: filterIds.stockStatus,
    start,
    end,
  });
}

export async function fetchFilteredProductsCount(
  filterIds: CatalogFilterIds,
): Promise<number> {
  return client.fetch<number>(`count(${filteredProductsCountQuery})`, {
    categoryCount: filterIds.categoryIds.length,
    categoryIds: filterIds.categoryIds,
    brandCount: filterIds.brandIds.length,
    brandIds: filterIds.brandIds,
    stockStatus: filterIds.stockStatus,
  });
}
