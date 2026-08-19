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

function stripHtml(html: string): string {
  return decodeEntities(html)
    .replace(/<br\s*\/?>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/\s+/g, " ")
    .trim();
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

function summarizeDescription(text: string): string | null {
  const cleaned = text.trim();
  if (cleaned.length < 8) {
    return null;
  }

  const sizeWord =
    cleaned.match(
      /\b(XX-?Large|X-?Large|Extra-?Large|Large|Medium|Small|X-?Small|Pediatric|Adult|Infant|Neonate|Newborn|Toddler)\b/i,
    )?.[0] ?? null;

  const dimensions =
    cleaned.match(/\d+(?:\.\d+)?(?:\\)?"\s*[x×]\s*\d+(?:\.\d+)?(?:\\)?"/i)?.[0] ??
    null;

  const closure =
    cleaned.match(/\b(Snap-Type|Pin-Type|Drawstring|Zip(?:per)?)\b/i)?.[0] ??
    null;

  const material =
    cleaned.match(/\b(Cotton|Plastic|Vinyl|Latex-Free|Sterile|Non-Sterile|Foam)\b/i)?.[0] ??
    null;

  const color =
    cleaned.match(/\b(White|Tan|Pink|Blue|Clear|Transparent|Black)\b/i)?.[0] ??
    null;

  const pack =
    cleaned.match(/\b\d[\d,.\/]*(?:\/|\s)(?:cs|ea|bx|pk|dz|canister(?:s)?)\b/i)?.[0] ??
    null;

  const distinctParts = [sizeWord, dimensions, closure, material, color, pack].filter(
    (part, index, array): part is string =>
      Boolean(part) && array.indexOf(part) === index,
  );

  if (distinctParts.length >= 2) {
    return distinctParts.join(" · ");
  }

  if (distinctParts.length === 1) {
    return distinctParts[0]!;
  }

  const clauses = cleaned.split(",").map((clause) => clause.trim()).filter(Boolean);
  if (clauses.length >= 2) {
    const tail = clauses.slice(1).join(", ");
    if (tail.length >= 8 && tail.length <= 100) {
      return tail;
    }
  }

  if (cleaned.length <= 100) {
    return cleaned;
  }

  return `${cleaned.slice(0, 97).trim()}…`;
}

/** Derive a short option label from WooCommerce HTML description text. */
export function extractLabelFromHtml(
  html: string | null | undefined,
  sku?: string | null,
): string | null {
  if (!html) {
    return null;
  }

  const normalizedSku = sku?.trim();
  const paragraphs = html.match(/<p[^>]*>[\s\S]*?<\/p>/gi) ?? [];
  const candidates = paragraphs.length > 0 ? paragraphs : [html];

  for (const paragraph of candidates) {
    const text = stripHtml(paragraph);
    if (!text || text.length < 8) {
      continue;
    }

    if (normalizedSku && text === normalizedSku) {
      continue;
    }

    const label = summarizeDescription(text);
    if (label) {
      return label;
    }
  }

  return null;
}

/** Human-readable label for a simple product merged into a variable group. */
export function extractVariationLabel(product: WooExportProduct): string | null {
  const sku = product.sku?.trim();
  const sources = [product.descriptionHtml, product.shortDescriptionHtml];

  for (const html of sources) {
    const label = extractLabelFromHtml(html, sku);
    if (label) {
      return label;
    }
  }

  const imageLabel = product.images[0]?.alt?.trim() || product.images[0]?.name?.trim();
  if (imageLabel && imageLabel !== sku && imageLabel.length >= 4) {
    return imageLabel;
  }

  return null;
}

function inferAttributeName(labels: string[]): string {
  if (labels.every((label) => COUNT_RE.test(label))) {
    return "Count";
  }

  if (
    labels.some((label) =>
      /\b(small|medium|large|\d+(?:\.\d+)?(?:\\)?"\s*[x×])/i.test(label),
    )
  ) {
    return "Size";
  }

  if (labels.some((label) => label.includes(" · "))) {
    return "Option";
  }

  return "Option";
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

  const descriptionLabel = extractVariationLabel(product);
  if (descriptionLabel) {
    return {
      attributeName: "Option",
      option: descriptionLabel,
      label: descriptionLabel,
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
    attributeName: "Option",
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

  const attributeName = inferAttributeName(
    variationMeta.map((entry) => entry.label),
  );

  const options = [
    ...new Set(variationMeta.map((entry) => entry.option)),
  ].sort((left, right) => left.localeCompare(right, undefined, { numeric: true }));

  const variations = variationMeta.map(({ member, option, label }) => ({
    wooCommerceId: member.wooCommerceId,
    sku: member.sku,
    name: label,
    attributes: [{ name: attributeName, option }],
    descriptionHtml: member.descriptionHtml || member.shortDescriptionHtml || undefined,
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
