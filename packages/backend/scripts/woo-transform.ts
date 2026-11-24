export const MAX_LISTING_CATEGORIES = 16;
export const MAX_DESCRIPTION_CHARS = 20_000;

export type WooExportImage = {
  sourceUrl?: string | null;
};

export type WooExportVariation = {
  wooCommerceId: number;
  sku?: string | null;
  name?: string | null;
  attributes?: Array<{ name?: string | null; option?: string | null }>;
  price?: number | null;
  regularPrice?: number | null;
  image?: WooExportImage | null;
};

export type WooExportCategoryRef = {
  wooCommerceId: number;
  title: string;
  slug: string;
};

export type WooExportBrandRef = {
  wooCommerceId: number;
  title: string;
  slug: string;
};

export type WooExportProduct = {
  wooCommerceId: number;
  title: string;
  slug: string;
  sku?: string | null;
  productType?: string | null;
  status?: string | null;
  catalogVisibility?: string | null;
  descriptionHtml?: string | null;
  shortDescriptionHtml?: string | null;
  images?: WooExportImage[];
  price?: number | null;
  regularPrice?: number | null;
  variations?: WooExportVariation[];
  categories?: WooExportCategoryRef[];
  brands?: WooExportBrandRef[];
};

export type WooExportCategory = {
  wooCommerceId: number;
  title: string;
  slug: string;
  parentWooCommerceId?: number | null;
  description?: string | null;
};

export type WooExportBrand = {
  wooCommerceId: number;
  title: string;
  slug: string;
};

export type ImportSku = {
  sku: string;
  title: string;
  slug: string;
  description?: string;
  brand?: string;
  distributionClass: "otc" | "provider_only";
  status: "active";
  imageUrl?: string;
  wooCommerceId: number;
  wooParentId?: number;
  variantLabel?: string;
  wooRetailPrice: number;
  wooCategoryIds: number[];
  mergedWooCommerceIds: number[];
  importListIndex: number;
};

export type ImportCategory = {
  slug: string;
  title: string;
  isRoot: boolean;
  description?: string;
  wooCommerceId: number;
  parentWooCommerceId?: number;
  productCount: number;
};

export type ImportBrand = {
  slug: string;
  title: string;
  wooCommerceId: number;
  productCount: number;
};

export type TransformStats = {
  inputProducts: number;
  skippedHiddenOrDraft: number;
  skippedNoPrice: number;
  flattenedVariations: number;
  mergedSameTitle: number;
  uniquifiedSkus: number;
  outputSkus: number;
  categories: number;
  brands: number;
  rootCategories: number;
};

function decodeEntities(value: string): string {
  return value
    .replace(/&amp;/g, "&")
    .replace(/&quot;/g, '"')
    .replace(/&#0*39;/g, "'")
    .replace(/&apos;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">");
}

export function slugify(value: string): string {
  return decodeEntities(value)
    .toLowerCase()
    .replace(/&/g, "and")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 80);
}

export function normalizeTitle(title: string): string {
  return decodeEntities(title)
    .replace(/\s+- copy$/i, "")
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase();
}

function asPrice(value: unknown): number | null {
  if (typeof value === "number" && Number.isFinite(value) && value >= 0) {
    return Math.round(value * 100) / 100;
  }
  return null;
}

function descriptionFor(product: WooExportProduct): string | undefined {
  const html = (product.descriptionHtml || product.shortDescriptionHtml || "").trim();
  if (!html) return undefined;
  return html.slice(0, MAX_DESCRIPTION_CHARS);
}

function imageUrlFor(
  product: WooExportProduct,
  variation?: WooExportVariation,
): string | undefined {
  const url =
    variation?.image?.sourceUrl?.trim() ||
    product.images?.find((image) => image.sourceUrl?.trim())?.sourceUrl?.trim();
  return url || undefined;
}

function categoryIdsFor(product: WooExportProduct): number[] {
  const ids: number[] = [];
  for (const category of product.categories ?? []) {
    if (!ids.includes(category.wooCommerceId)) {
      ids.push(category.wooCommerceId);
    }
    if (ids.length >= MAX_LISTING_CATEGORIES) break;
  }
  return ids;
}

function isProviderOnly(product: WooExportProduct): boolean {
  return (product.categories ?? []).some((category) => {
    const haystack = `${category.slug} ${category.title}`.toLowerCase();
    return haystack.includes("prescription");
  });
}

export function isCatalogVisible(product: WooExportProduct): boolean {
  if ((product.status ?? "publish") !== "publish") return false;
  return (product.catalogVisibility ?? "visible") !== "hidden";
}

function pickParentPrice(product: WooExportProduct): number | null {
  const variations = product.variations ?? [];
  if (variations.length === 1) {
    const variationPrice =
      asPrice(variations[0]?.price) ?? asPrice(variations[0]?.regularPrice);
    if (variationPrice != null) return variationPrice;
  }
  return asPrice(product.price) ?? asPrice(product.regularPrice);
}

export type Flattened = {
  sku: string;
  title: string;
  slug: string;
  description?: string;
  brand?: string;
  imageUrl?: string;
  wooCommerceId: number;
  wooParentId?: number;
  variantLabel?: string;
  wooRetailPrice: number;
  wooCategoryIds: number[];
  distributionClass: "otc" | "provider_only";
};

function brandTitle(product: WooExportProduct): string | undefined {
  const title = product.brands?.[0]?.title?.trim();
  return title ? decodeEntities(title) : undefined;
}

function variationLabelFor(variation: WooExportVariation): string | undefined {
  const fromAttrs = (variation.attributes ?? [])
    .map((attr) => attr.option?.trim())
    .filter((opt): opt is string => Boolean(opt))
    .map((opt) => decodeEntities(opt))
    .join(" / ");
  const fallback = variation.name?.trim()
    ? decodeEntities(variation.name.trim())
    : undefined;
  const label = (fromAttrs || fallback)?.trim();
  return label ? label.slice(0, 100) : undefined;
}

export function flattenProduct(product: WooExportProduct): Flattened[] {
  const variations = product.variations ?? [];
  const distinctSkus = [
    ...new Set(
      variations
        .map((variation) => variation.sku?.trim())
        .filter((sku): sku is string => Boolean(sku)),
    ),
  ];

  if (product.productType === "variable" && distinctSkus.length > 1) {
    const rows: Flattened[] = [];
    for (const variation of variations) {
      const sku = variation.sku?.trim();
      const price = asPrice(variation.price) ?? asPrice(variation.regularPrice) ?? pickParentPrice(product);
      if (!sku || price == null) continue;
      const variationName = variation.name?.trim();
      const title = variationName
        ? `${decodeEntities(product.title)} – ${decodeEntities(variationName)}`
        : decodeEntities(product.title);
      const variantLabel = variationLabelFor(variation);
      rows.push({
        sku,
        title,
        slug: slugify(variation.sku ?? "") || slugify(`${product.slug}-${variation.wooCommerceId}`),
        description: descriptionFor(product),
        brand: brandTitle(product),
        imageUrl: imageUrlFor(product, variation),
        wooCommerceId: variation.wooCommerceId,
        wooParentId: product.wooCommerceId,
        ...(variantLabel ? { variantLabel } : {}),
        wooRetailPrice: price,
        wooCategoryIds: categoryIdsFor(product),
        distributionClass: isProviderOnly(product) ? "provider_only" : "otc",
      });
    }
    return rows;
  }

  const price = pickParentPrice(product);
  if (price == null) return [];

  const sku = product.sku?.trim() || `WOO-${product.wooCommerceId}`;
  return [
    {
      sku,
      title: decodeEntities(product.title),
      slug: slugify(product.slug) || slugify(sku) || slugify(`woo-${product.wooCommerceId}`),
      description: descriptionFor(product),
      brand: brandTitle(product),
      imageUrl: imageUrlFor(product),
      wooCommerceId: product.wooCommerceId,
      wooRetailPrice: price,
      wooCategoryIds: categoryIdsFor(product),
      distributionClass: isProviderOnly(product) ? "provider_only" : "otc",
    },
  ];
}

function preferRow(left: Flattened, right: Flattened): Flattened {
  const leftScore = (left.imageUrl ? 1 : 0) * 10 + (left.description?.length ?? 0);
  const rightScore = (right.imageUrl ? 1 : 0) * 10 + (right.description?.length ?? 0);
  const winner = rightScore > leftScore ? right : left;
  const other = winner === left ? right : left;
  return {
    ...winner,
    wooCommerceId: Math.min(left.wooCommerceId, right.wooCommerceId),
    wooCategoryIds: [...new Set([...left.wooCategoryIds, ...right.wooCategoryIds])].slice(
      0,
      MAX_LISTING_CATEGORIES,
    ),
    description:
      (winner.description?.length ?? 0) >= (other.description?.length ?? 0)
        ? winner.description
        : other.description,
    imageUrl: winner.imageUrl ?? other.imageUrl,
  };
}

export function transformWooCatalog(input: {
  products: WooExportProduct[];
  categories: WooExportCategory[];
  brands: WooExportBrand[];
}): {
  skus: ImportSku[];
  categories: ImportCategory[];
  brands: ImportBrand[];
  stats: TransformStats;
} {
  const stats: TransformStats = {
    inputProducts: input.products.length,
    skippedHiddenOrDraft: 0,
    skippedNoPrice: 0,
    flattenedVariations: 0,
    mergedSameTitle: 0,
    uniquifiedSkus: 0,
    outputSkus: 0,
    categories: 0,
    brands: 0,
    rootCategories: 0,
  };

  const flattened: Flattened[] = [];
  for (const product of input.products) {
    if (!isCatalogVisible(product)) {
      stats.skippedHiddenOrDraft += 1;
      continue;
    }
    const rows = flattenProduct(product);
    if (rows.length === 0) {
      stats.skippedNoPrice += 1;
      continue;
    }
    if (rows.length > 1) stats.flattenedVariations += rows.length - 1;
    flattened.push(...rows);
  }

  const bySku = new Map<string, Flattened[]>();
  for (const row of flattened) {
    const group = bySku.get(row.sku) ?? [];
    group.push(row);
    bySku.set(row.sku, group);
  }

  const uniqueRows: Array<Flattened & { mergedWooCommerceIds: number[] }> = [];
  for (const [sku, group] of bySku) {
    if (group.length === 1) {
      const row = group[0]!;
      uniqueRows.push({ ...row, mergedWooCommerceIds: [row.wooCommerceId] });
      continue;
    }

    const byTitle = new Map<string, Flattened[]>();
    for (const row of group) {
      const key = normalizeTitle(row.title);
      const titleGroup = byTitle.get(key) ?? [];
      titleGroup.push(row);
      byTitle.set(key, titleGroup);
    }

    if (byTitle.size === 1) {
      stats.mergedSameTitle += group.length - 1;
      let merged = group[0]!;
      const mergedIds = [merged.wooCommerceId];
      for (const extra of group.slice(1)) {
        merged = preferRow(merged, extra);
        mergedIds.push(extra.wooCommerceId);
      }
      uniqueRows.push({
        ...merged,
        sku,
        mergedWooCommerceIds: [...new Set(mergedIds)].sort((a, b) => a - b),
      });
      continue;
    }

    for (const row of group) {
      stats.uniquifiedSkus += 1;
      uniqueRows.push({
        ...row,
        sku: `${sku}__${row.wooCommerceId}`,
        slug: slugify(`${row.slug}-${row.wooCommerceId}`) || row.slug,
        mergedWooCommerceIds: [row.wooCommerceId],
      });
    }
  }

  uniqueRows.sort((left, right) => {
    const title = left.title.localeCompare(right.title);
    if (title !== 0) return title;
    return left.sku.localeCompare(right.sku);
  });

  const usedSlugs = new Set<string>();
  const skus: ImportSku[] = uniqueRows.map((row, index) => {
    let slug = row.slug || slugify(row.sku) || slugify(`woo-${row.wooCommerceId}`);
    if (usedSlugs.has(slug)) {
      slug = slugify(`${slug}-${row.wooCommerceId}`) || `${slug}-${row.wooCommerceId}`;
    }
    usedSlugs.add(slug);
    return {
      sku: row.sku,
      title: row.title,
      slug,
      description: row.description,
      brand: row.brand,
      distributionClass: row.distributionClass,
      status: "active",
      imageUrl: row.imageUrl,
      wooCommerceId: row.wooCommerceId,
      ...(row.wooParentId !== undefined ? { wooParentId: row.wooParentId } : {}),
      ...(row.variantLabel ? { variantLabel: row.variantLabel } : {}),
      wooRetailPrice: row.wooRetailPrice,
      wooCategoryIds: row.wooCategoryIds,
      mergedWooCommerceIds: row.mergedWooCommerceIds,
      importListIndex: index,
    };
  });

  const listedCategoryIds = new Set<number>();
  const brandCounts = new Map<string, number>();
  for (const sku of skus) {
    for (const categoryId of sku.wooCategoryIds) listedCategoryIds.add(categoryId);
    if (sku.brand) {
      const slug = slugify(sku.brand);
      brandCounts.set(slug, (brandCounts.get(slug) ?? 0) + 1);
    }
  }

  const categories: ImportCategory[] = input.categories.map((category) => {
    const parentWooCommerceId = category.parentWooCommerceId ?? undefined;
    const description = category.description?.trim();
    return {
      slug: category.slug,
      title: decodeEntities(category.title),
      isRoot: parentWooCommerceId == null,
      description: description || undefined,
      wooCommerceId: category.wooCommerceId,
      parentWooCommerceId,
      productCount: 0,
    };
  });

  const usedBrandSlugs = new Set<string>();
  const brands: ImportBrand[] = [];
  for (const brand of input.brands) {
    const slug = brand.slug || slugify(brand.title);
    if (usedBrandSlugs.has(slug)) continue;
    usedBrandSlugs.add(slug);
    brands.push({
      slug,
      title: decodeEntities(brand.title),
      wooCommerceId: brand.wooCommerceId,
      productCount: brandCounts.get(slug) ?? 0,
    });
  }
  for (const [slug, productCount] of brandCounts) {
    if (usedBrandSlugs.has(slug)) continue;
    brands.push({
      slug,
      title: slug,
      wooCommerceId: -1,
      productCount,
    });
  }

  stats.outputSkus = skus.length;
  stats.categories = categories.length;
  stats.brands = brands.length;
  stats.rootCategories = categories.filter((category) => category.isRoot).length;

  return { skus, categories, brands, stats };
}
