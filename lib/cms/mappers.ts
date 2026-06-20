import type { Media, Product } from "@/payload-types";
import type {
  BrandItem,
  CategoryItem,
  ProductAttribute,
  ProductDetail,
  ProductListItem,
  ProductVariation,
  SearchResult,
  SolutionProductListItem,
  StockStatus,
} from "@/lib/cms/types";

type PayloadMedia = string | number | Media | null | undefined;

type WooImageShape = {
  image?: PayloadMedia;
  sourceUrl?: string | null;
  alt?: string | null;
  name?: string | null;
};

type ProductDoc = {
  id: string | number;
  title: string;
  slug: string;
  sku?: string | null;
  price?: number | null;
  regularPrice?: number | null;
  onSale?: boolean | null;
  stockStatus?: StockStatus | null;
  productType?: string | null;
  variations?: Array<{
    wooCommerceId?: number | null;
    sku?: string | null;
    name?: string | null;
    descriptionHtml?: string | null;
    attributes?: Array<{ name: string; option: string }> | null;
    price?: number | null;
    regularPrice?: number | null;
    salePrice?: number | null;
    onSale?: boolean | null;
    stockStatus?: StockStatus | null;
    manageStock?: boolean | null;
    stockQuantity?: number | null;
    image?: WooImageShape | null;
  }> | null;
  attributes?: Array<{
    name: string;
    slug?: string | null;
    visible?: boolean | null;
    usedForVariations?: boolean | null;
    options?: Array<string | { value?: string | null }> | null;
  }> | null;
  images?: WooImageShape[] | null;
  shortDescriptionHtml?: string | null;
  descriptionHtml?: string | null;
  manageStock?: boolean | null;
  stockQuantity?: number | null;
  weight?: string | null;
  tags?: Array<string | { tag?: string | null }> | null;
  categories?: Array<
    | string
    | {
        id: string | number;
        title: string;
        slug: string;
      }
  > | null;
  brand?:
    | string
    | {
        id: string | number;
        title: string;
      }
    | null;
};

function mediaUrl(media: PayloadMedia): string | null {
  if (!media || typeof media === "string" || typeof media === "number") return null;
  return media.url ?? null;
}

export function resolveImage(
  image?: WooImageShape | null,
  fallbackAlt?: string | null,
): { imageUrl: string | null; imageAlt: string | null } {
  if (!image) {
    return { imageUrl: null, imageAlt: fallbackAlt ?? null };
  }

  return {
    imageUrl: mediaUrl(image.image) ?? image.sourceUrl ?? null,
    imageAlt: image.alt ?? image.name ?? fallbackAlt ?? null,
  };
}

function variationPrices(variations: ProductDoc["variations"]): number[] {
  return (variations ?? [])
    .map((variation) => variation.price)
    .filter((price): price is number => price != null);
}

function mapAttributes(
  attributes: ProductDoc["attributes"],
): ProductAttribute[] {
  return (attributes ?? []).map((attribute) => ({
    name: attribute.name,
    slug: attribute.slug,
    visible: attribute.visible ?? undefined,
    usedForVariations: attribute.usedForVariations ?? undefined,
    options: (attribute.options ?? [])
      .map((option) => (typeof option === "string" ? option : option.value))
      .filter((option): option is string => Boolean(option)),
  }));
}

function mapVariations(
  variations: ProductDoc["variations"],
): ProductVariation[] {
  return (variations ?? []).map((variation) => {
    const { imageUrl, imageAlt } = resolveImage(
      variation.image,
      variation.name ?? variation.sku,
    );

    return {
      wooCommerceId: variation.wooCommerceId ?? 0,
      sku: variation.sku ?? null,
      name: variation.name ?? null,
      descriptionHtml: variation.descriptionHtml ?? null,
      attributes: variation.attributes ?? [],
      price: variation.price ?? null,
      regularPrice: variation.regularPrice ?? null,
      salePrice: variation.salePrice ?? null,
      onSale: variation.onSale ?? false,
      stockStatus: variation.stockStatus ?? "instock",
      manageStock: variation.manageStock ?? false,
      stockQuantity: variation.stockQuantity ?? null,
      imageUrl,
      imageAlt,
    };
  });
}

export function mapProductListItem(doc: ProductDoc | Product): ProductListItem {
  const prices = variationPrices(doc.variations);
  const primaryImage = resolveImage(doc.images?.[0], doc.title);
  const primaryAttribute = (doc.attributes ?? []).find(
    (attribute) => attribute.usedForVariations,
  );

  return {
    _id: String(doc.id),
    title: doc.title,
    slug: doc.slug,
    sku: doc.sku ?? null,
    price: doc.price ?? null,
    regularPrice: doc.regularPrice ?? null,
    onSale: doc.onSale ?? false,
    stockStatus: doc.stockStatus ?? "instock",
    productType: doc.productType ?? null,
    variationCount: doc.variations?.length ?? 0,
    minVariationPrice: prices.length > 0 ? Math.min(...prices) : null,
    maxVariationPrice: prices.length > 0 ? Math.max(...prices) : null,
    primaryAttributeName: primaryAttribute?.name ?? null,
    imageUrl: primaryImage.imageUrl,
    imageAlt: primaryImage.imageAlt,
  };
}

export function mapSolutionProductListItem(
  doc: ProductDoc | Product,
): SolutionProductListItem {
  const item = mapProductListItem(doc);
  const categoryIds = (doc.categories ?? [])
    .map((category) => {
      if (typeof category === "string") return category;
      if (typeof category === "number") return String(category);
      return String(category.id);
    })
    .filter(Boolean);

  return { ...item, categoryIds };
}

export function mapProductDetail(doc: ProductDoc | Product): ProductDetail {
  const listItem = mapProductListItem(doc);

  return {
    ...listItem,
    productType: doc.productType ?? "simple",
    shortDescriptionHtml: doc.shortDescriptionHtml ?? null,
    descriptionHtml: doc.descriptionHtml ?? null,
    manageStock: doc.manageStock ?? false,
    stockQuantity: doc.stockQuantity ?? null,
    weight: doc.weight ?? null,
    tags: (doc.tags ?? [])
      .map((tag) => (typeof tag === "string" ? tag : tag.tag))
      .filter((tag): tag is string => Boolean(tag)),
    attributes: mapAttributes(doc.attributes),
    variations: mapVariations(doc.variations),
    categories: (doc.categories ?? [])
      .filter((category): category is { id: string | number; title: string; slug: string } =>
        typeof category !== "string",
      )
      .map((category) => ({
        _id: String(category.id),
        title: category.title,
        slug: category.slug,
      })),
    brand:
      doc.brand &&
      typeof doc.brand !== "string" &&
      typeof doc.brand !== "number"
        ? {
            _id: String(doc.brand.id),
            title: doc.brand.title,
          }
        : null,
  };
}

export function mapCategoryItem(
  doc: { id: string | number; title: string; slug: string },
  productCount: number,
): CategoryItem {
  return {
    _id: String(doc.id),
    title: doc.title,
    slug: doc.slug,
    productCount,
  };
}

export function mapBrandItem(
  doc: { id: string | number; title: string; slug: string },
  productCount: number,
): BrandItem {
  return {
    _id: String(doc.id),
    title: doc.title,
    slug: doc.slug,
    productCount,
  };
}

export function scoreSearchResult(
  product: ProductListItem,
  term: string,
  exactSku?: string | null,
): SearchResult {
  const normalizedTerm = term.toLowerCase();
  let score = 0;

  if (exactSku && product.sku === exactSku) score += 10;
  if (product.sku?.toLowerCase().includes(normalizedTerm)) score += 5;
  if (product.title.toLowerCase().includes(normalizedTerm)) score += 3;

  return { ...product, _score: score };
}
