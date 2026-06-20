import type { CollectionSlug, Where } from "payload";

import { getPayloadClient } from "@/lib/cms/get-payload";
import { publishedProductFilter } from "@/payload/fields/shared";

export function publishedProductsWhere(extra?: Where): Where {
  if (!extra) {
    return publishedProductFilter;
  }

  return {
    and: [publishedProductFilter, extra],
  };
}

export async function countDocuments(
  collection: CollectionSlug,
  where?: Where,
): Promise<number> {
  const payload = await getPayloadClient();
  const result = await payload.count({
    collection,
    ...(where ? { where } : {}),
  });

  return result.totalDocs;
}

export const productListSelect = {
  id: true,
  title: true,
  slug: true,
  sku: true,
  price: true,
  regularPrice: true,
  onSale: true,
  stockStatus: true,
  productType: true,
  variations: true,
  attributes: true,
  images: true,
} as const;

export const productDetailSelect = {
  ...productListSelect,
  shortDescriptionHtml: true,
  descriptionHtml: true,
  manageStock: true,
  stockQuantity: true,
  weight: true,
  tags: true,
  categories: true,
  brand: true,
} as const;
