import type {
  BrandItem,
  CategoryItem,
  ProductAttribute,
  ProductDetail,
  ProductListItem,
  ProductVariation,
  SolutionProductListItem,
  StockStatus,
} from "./types";

type AnyRecord = Record<string, unknown>;

const stockStatuses = new Set<StockStatus>([
  "instock",
  "outofstock",
  "onbackorder",
]);

function isRecord(value: unknown): value is AnyRecord {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function asString(value: unknown): string | null {
  return typeof value === "string" && value.length > 0 ? value : null;
}

export function asNumber(value: unknown): number | null {
  if (typeof value === "number" && Number.isFinite(value)) {
    return value;
  }

  if (typeof value === "string" && value.trim() !== "") {
    const parsed = Number.parseFloat(value);
    return Number.isFinite(parsed) ? parsed : null;
  }

  return null;
}

function asBoolean(value: unknown, fallback = false): boolean {
  return typeof value === "boolean" ? value : fallback;
}

function asStockStatus(value: unknown): StockStatus {
  return typeof value === "string" && stockStatuses.has(value as StockStatus)
    ? (value as StockStatus)
    : "instock";
}

export function getRelationId(value: unknown): string | null {
  if (typeof value === "string" || typeof value === "number") {
    return String(value);
  }

  if (isRecord(value)) {
    const id = value.id;
    if (typeof id === "string" || typeof id === "number") {
      return String(id);
    }
  }

  return null;
}

export function getMediaUrl(value: unknown): string | null {
  if (!isRecord(value)) return null;

  const sourceUrl = asString(value.sourceUrl);
  if (sourceUrl) return sourceUrl;

  const url = asString(value.url);
  if (url) return url;

  const filename = asString(value.filename);
  return filename ? `/media/${filename}` : null;
}

export function getMediaAlt(value: unknown): string | null {
  if (!isRecord(value)) return null;
  return asString(value.alt) ?? asString(value.filename);
}

function mapUploadImage(value: unknown): { imageAlt: string | null; imageUrl: string | null } {
  if (!isRecord(value)) return { imageUrl: null, imageAlt: null };

  const media = value.image;

  return {
    imageUrl: asString(value.sourceUrl) ?? getMediaUrl(media),
    imageAlt:
      asString(value.alt) ?? getMediaAlt(media) ?? asString(value.name),
  };
}

function firstArrayItem(value: unknown): unknown {
  return Array.isArray(value) && value.length > 0 ? value[0] : null;
}

function mapProductImage(doc: AnyRecord): { imageAlt: string | null; imageUrl: string | null } {
  return mapUploadImage(firstArrayItem(doc.images));
}

export function toStringArray(value: unknown): string[] {
  if (!Array.isArray(value)) return [];

  return value
    .map((item) => {
      if (typeof item === "string") return item;
      if (typeof item === "number") return String(item);
      if (isRecord(item)) return asString(item.value) ?? asString(item.name);
      return null;
    })
    .filter((item): item is string => Boolean(item));
}

function mapAttributes(value: unknown): ProductAttribute[] {
  if (!Array.isArray(value)) return [];

  return value
    .filter(isRecord)
    .map((attribute) => ({
      name: asString(attribute.name) ?? "",
      slug: asString(attribute.slug),
      visible: asBoolean(attribute.visible, true),
      usedForVariations: asBoolean(attribute.usedForVariations),
      options: toStringArray(attribute.options),
    }))
    .filter((attribute) => attribute.name.length > 0);
}

function mapVariationAttributes(value: unknown): Array<{ name: string; option: string }> {
  if (!Array.isArray(value)) return [];

  return value
    .filter(isRecord)
    .map((attribute) => ({
      name: asString(attribute.name) ?? "",
      option: asString(attribute.option) ?? "",
    }))
    .filter((attribute) => attribute.name.length > 0 || attribute.option.length > 0);
}

function mapVariations(value: unknown): ProductVariation[] {
  if (!Array.isArray(value)) return [];

  return value.filter(isRecord).map((variation, index) => {
    const image = mapUploadImage(variation.image);

    return {
      wooCommerceId: asNumber(variation.wooCommerceId) ?? index,
      sku: asString(variation.sku),
      name: asString(variation.name),
      descriptionHtml: asString(variation.descriptionHtml),
      attributes: mapVariationAttributes(variation.attributes),
      price: asNumber(variation.price),
      regularPrice: asNumber(variation.regularPrice),
      salePrice: asNumber(variation.salePrice),
      onSale: asBoolean(variation.onSale),
      stockStatus: asStockStatus(variation.stockStatus),
      manageStock: asBoolean(variation.manageStock),
      stockQuantity: asNumber(variation.stockQuantity),
      imageUrl: image.imageUrl,
      imageAlt: image.imageAlt,
    };
  });
}

function priceRange(variations: ProductVariation[]): {
  max: number | null;
  min: number | null;
} {
  const prices = variations
    .map((variation) => variation.price)
    .filter((price): price is number => typeof price === "number");

  if (prices.length === 0) {
    return { min: null, max: null };
  }

  return {
    min: Math.min(...prices),
    max: Math.max(...prices),
  };
}

export function mapProductListItem(doc: unknown): ProductListItem {
  const record = isRecord(doc) ? doc : {};
  const variations = mapVariations(record.variations);
  const attributes = mapAttributes(record.attributes);
  const range = priceRange(variations);
  const image = mapProductImage(record);
  const title = asString(record.title) ?? "Untitled product";

  return {
    _id: getRelationId(record) ?? "",
    title,
    slug: asString(record.slug) ?? "",
    sku: asString(record.sku),
    price: asNumber(record.price),
    regularPrice: asNumber(record.regularPrice),
    onSale: asBoolean(record.onSale),
    stockStatus: asStockStatus(record.stockStatus),
    productType: asString(record.productType),
    variationCount: variations.length,
    minVariationPrice: range.min,
    maxVariationPrice: range.max,
    primaryAttributeName:
      attributes.find((attribute) => attribute.usedForVariations)?.name ?? null,
    imageUrl: image.imageUrl,
    imageAlt: image.imageAlt ?? title,
  };
}

function mapCategoryRelation(value: unknown): ProductDetail["categories"][number] | null {
  if (!isRecord(value)) return null;

  const id = getRelationId(value);
  const title = asString(value.title);
  const slug = asString(value.slug);

  if (!id || !title || !slug) return null;

  return { _id: id, title, slug };
}

function mapBrandRelation(value: unknown): ProductDetail["brand"] {
  if (!isRecord(value)) return null;

  const id = getRelationId(value);
  const title = asString(value.title);

  if (!id || !title) return null;

  return { _id: id, title };
}

export function mapProductDetail(doc: unknown): ProductDetail {
  const record = isRecord(doc) ? doc : {};
  const listItem = mapProductListItem(record);

  return {
    ...listItem,
    shortDescriptionHtml: asString(record.shortDescriptionHtml),
    descriptionHtml: asString(record.descriptionHtml),
    productType: asString(record.productType) ?? "simple",
    manageStock: asBoolean(record.manageStock),
    stockQuantity: asNumber(record.stockQuantity),
    weight: asString(record.weight),
    tags: toStringArray(record.tags),
    attributes: mapAttributes(record.attributes),
    variations: mapVariations(record.variations),
    categories: Array.isArray(record.categories)
      ? record.categories
          .map(mapCategoryRelation)
          .filter(
            (category): category is ProductDetail["categories"][number] =>
              Boolean(category),
          )
      : [],
    brand: mapBrandRelation(record.brand),
  };
}

export function mapSolutionProduct(doc: unknown): SolutionProductListItem {
  const record = isRecord(doc) ? doc : {};
  const categoryIds = Array.isArray(record.categories)
    ? record.categories
        .map(getRelationId)
        .filter((id): id is string => Boolean(id))
    : [];

  return {
    ...mapProductListItem(record),
    categoryIds,
  };
}

export function mapCategoryItem(doc: unknown, productCount = 0): CategoryItem {
  const record = isRecord(doc) ? doc : {};

  return {
    _id: getRelationId(record) ?? "",
    title: asString(record.title) ?? "Untitled category",
    slug: asString(record.slug) ?? "",
    productCount,
  };
}

export function mapBrandItem(doc: unknown, productCount = 0): BrandItem {
  const record = isRecord(doc) ? doc : {};

  return {
    _id: getRelationId(record) ?? "",
    title: asString(record.title) ?? "Untitled brand",
    slug: asString(record.slug) ?? "",
    productCount,
  };
}
