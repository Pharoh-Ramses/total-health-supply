import type { WooExportProduct } from "./export-types";

const UNIT_SUFFIX_RE = /\s*\((pr|cs|ea|bx|pk|each)\)\s*$/i;
const COUNT_RE =
  /\b(\d+)\s*(ct|count|pk|pack|bx|box|ea|each|units?)\b/i;
const SLUG_COUNT_RE = /-(\d+)-(ct|count|pk|pack|bx|box|ea|each)(?:-|$)/i;

export interface ConsolidationStats {
  inputProducts: number;
  outputProducts: number;
  mergedGroups: number;
  mergedMembers: number;
  passthroughVariable: number;
  passthroughSimple: number;
}

export interface ConsolidatedProduct extends WooExportProduct {
  /** Woo IDs absorbed into this document (includes canonical wooCommerceId). */
  mergedWooCommerceIds: number[];
}

function decodeEntities(value: string): string {
  return value.replace(/&amp;/g, "&").replace(/&#0*39;/g, "'");
}

function normalizeTitle(title: string): string {
  return decodeEntities(title)
    .replace(UNIT_SUFFIX_RE, "")
    .replace(COUNT_RE, "")
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase();
}

function slugify(value: string): string {
  return decodeEntities(value)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 96);
}

export function groupKey(product: WooExportProduct): string {
  const brandSlug = product.brands[0]?.slug ?? "no-brand";
  return `${brandSlug}|${normalizeTitle(product.title)}`;
}

function extractPackSize(product: WooExportProduct): string | null {
  const titleMatch = product.title.match(COUNT_RE);
  if (titleMatch) {
    return titleMatch[0].replace(/\s+/g, " ");
  }

  const slugMatch = product.slug.match(SLUG_COUNT_RE);
  if (slugMatch) {
    return `${slugMatch[1]} ${slugMatch[2]}`;
  }

  return null;
}

function variationOption(product: WooExportProduct): {
  attributeName: string;
  option: string;
  label: string;
} {
  const packSize = extractPackSize(product);
  if (packSize) {
    return {
      attributeName: "Count",
      option: packSize,
      label: packSize,
    };
  }

  const sku = product.sku?.trim();
  if (sku) {
    return {
      attributeName: "Configuration",
      option: sku,
      label: sku,
    };
  }

  return {
    attributeName: "Configuration",
    option: String(product.wooCommerceId),
    label: `Item ${product.wooCommerceId}`,
  };
}

function pickCanonical(members: WooExportProduct[]): WooExportProduct {
  return [...members].sort((left, right) => {
    const imageDiff = right.images.length - left.images.length;
    if (imageDiff !== 0) {
      return imageDiff;
    }

    const descriptionDiff =
      right.descriptionHtml.length - left.descriptionHtml.length;
    if (descriptionDiff !== 0) {
      return descriptionDiff;
    }

    return left.wooCommerceId - right.wooCommerceId;
  })[0]!;
}

function uniqueImages(products: WooExportProduct[]): WooExportProduct["images"] {
  const seen = new Set<number>();
  const images: WooExportProduct["images"] = [];

  for (const product of products) {
    for (const image of product.images) {
      if (seen.has(image.wooCommerceId)) {
        continue;
      }
      seen.add(image.wooCommerceId);
      images.push(image);
    }
  }

  return images;
}

function mergeSimpleGroup(members: WooExportProduct[]): ConsolidatedProduct {
  const canonical = pickCanonical(members);
  const variationMeta = members.map((member) => ({
    member,
    ...variationOption(member),
  }));

  const attributeName = variationMeta.every(
    (entry) => entry.attributeName === "Count",
  )
    ? "Count"
    : variationMeta.every((entry) => entry.attributeName === "Configuration")
      ? "Configuration"
      : "Configuration";

  const options = [
    ...new Set(variationMeta.map((entry) => entry.option)),
  ].sort((left, right) => left.localeCompare(right, undefined, { numeric: true }));

  const variations = variationMeta.map(({ member, option, label }) => ({
    wooCommerceId: member.wooCommerceId,
    sku: member.sku,
    name: label,
    attributes: [{ name: attributeName, option }],
    price: member.price,
    regularPrice: member.regularPrice,
    salePrice: member.salePrice,
    onSale: member.onSale,
    stockStatus: member.stockStatus,
    manageStock: member.manageStock,
    stockQuantity: member.stockQuantity,
    image: member.images[0] ?? null,
    legacyPermalink: member.legacyPermalink,
  }));

  const prices = members
    .map((member) => member.price)
    .filter((price): price is number => price != null);
  const minPrice = prices.length > 0 ? Math.min(...prices) : null;

  const displayTitle = decodeEntities(canonical.title)
    .replace(UNIT_SUFFIX_RE, "")
    .replace(COUNT_RE, "")
    .replace(/\s+/g, " ")
    .trim();

  const baseSlug = slugify(displayTitle);
  const slug =
    baseSlug.length > 0
      ? `${baseSlug}-woo-${canonical.wooCommerceId}`
      : canonical.slug;

  return {
    ...canonical,
    wooCommerceId: canonical.wooCommerceId,
    title: displayTitle || canonical.title,
    slug,
    sku: "",
    productType: "variable",
    price: minPrice,
    attributes: [
      {
        name: attributeName,
        slug: attributeName.toLowerCase().replace(/\s+/g, "-"),
        visible: true,
        usedForVariations: true,
        options,
      },
    ],
    variations,
    images: uniqueImages(members),
    mergedWooCommerceIds: members
      .map((member) => member.wooCommerceId)
      .sort((left, right) => left - right),
  };
}

export function consolidateProducts(
  products: WooExportProduct[],
): { products: ConsolidatedProduct[]; stats: ConsolidationStats } {
  const passthroughVariable: WooExportProduct[] = [];
  const simpleByGroup = new Map<string, WooExportProduct[]>();

  for (const product of products) {
    if (product.productType === "variable" && product.variations.length > 0) {
      passthroughVariable.push(product);
      continue;
    }

    const key = groupKey(product);
    const group = simpleByGroup.get(key);
    if (group) {
      group.push(product);
    } else {
      simpleByGroup.set(key, [product]);
    }
  }

  const consolidated: ConsolidatedProduct[] = [];
  let mergedGroups = 0;
  let mergedMembers = 0;
  let passthroughSimple = 0;

  for (const members of simpleByGroup.values()) {
    if (members.length === 1) {
      const [member] = members;
      consolidated.push({
        ...member,
        mergedWooCommerceIds: [member.wooCommerceId],
      });
      passthroughSimple += 1;
      continue;
    }

    consolidated.push(mergeSimpleGroup(members));
    mergedGroups += 1;
    mergedMembers += members.length;
  }

  for (const product of passthroughVariable) {
    consolidated.push({
      ...product,
      mergedWooCommerceIds: [
        product.wooCommerceId,
        ...product.variations.map((variation) => variation.wooCommerceId),
      ],
    });
  }

  consolidated.sort((left, right) => left.wooCommerceId - right.wooCommerceId);

  return {
    products: consolidated,
    stats: {
      inputProducts: products.length,
      outputProducts: consolidated.length,
      mergedGroups,
      mergedMembers,
      passthroughVariable: passthroughVariable.length,
      passthroughSimple,
    },
  };
}
