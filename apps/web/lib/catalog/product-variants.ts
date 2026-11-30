import { UNIT_CODE_LINE } from "@/lib/catalog/packaging";
import type { ProductListItem, ProductVariation } from "@/lib/catalog/types";
import { formatPrice } from "@/lib/utils";

function stripHtml(html: string): string {
  return html
    .replace(/&amp;/g, "&")
    .replace(/&#0*39;/g, "'")
    .replace(/<br\s*\/?>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function extractLabelFromHtml(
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
    if (text.length <= 100) {
      return text;
    }
    return `${text.slice(0, 97).trim()}…`;
  }

  return null;
}

function isSkuLikeLabel(label: string, sku: string | null | undefined): boolean {
  if (!sku) {
    return false;
  }

  return label.trim().toLowerCase() === sku.trim().toLowerCase();
}

export function isVariableProduct(
  product: Pick<ProductListItem, "productType" | "variationCount">,
): boolean {
  return (
    product.productType === "variable" &&
    (product.variationCount ?? 0) > 0
  );
}

export function getVariationPriceRange(product: ProductListItem): {
  min: number | null;
  max: number | null;
} {
  const min = product.minVariationPrice ?? product.price;
  const max = product.maxVariationPrice ?? product.price;

  if (min == null && max == null) {
    return { min: null, max: null };
  }

  return {
    min: min ?? max ?? null,
    max: max ?? min ?? null,
  };
}

export function formatListPrice(product: ProductListItem): string {
  if (!isVariableProduct(product)) {
    return formatPrice(product.price);
  }

  const { min, max } = getVariationPriceRange(product);
  if (min == null) {
    return formatPrice(product.price);
  }

  if (max != null && max !== min) {
    return `${formatPrice(min)}\u00a0– ${formatPrice(max)}`;
  }

  return formatPrice(min);
}

const GENERIC_ATTRIBUTE_NAME = /^\s*(options?|variants?|variations?)\s*$/i;

export function meaningfulAttributeName(
  attributeName: string | null | undefined,
): string | null {
  const name = attributeName?.trim();
  if (!name || GENERIC_ATTRIBUTE_NAME.test(name)) return null;
  return name;
}

export function formatVariationCountLabel(count: number): string {
  return `${count.toLocaleString()} option${count === 1 ? "" : "s"}`;
}

export function getVariationOptionLabel(variation: ProductVariation): string {
  const attributeLabel = variation.attributes
    .map((attribute) => attribute.option)
    .filter(Boolean)
    .join(" · ");

  if (attributeLabel && !isSkuLikeLabel(attributeLabel, variation.sku)) {
    return attributeLabel;
  }

  const name = variation.name?.trim();
  if (name && !isSkuLikeLabel(name, variation.sku)) {
    return name;
  }

  const descriptionLabel = extractLabelFromHtml(
    variation.descriptionHtml,
    variation.sku,
  );
  if (descriptionLabel) {
    return descriptionLabel;
  }

  return attributeLabel || name || variation.sku || `Item ${variation.wooCommerceId}`;
}

export function getPrimaryAttributeName(
  attributeName: string | null | undefined,
): string {
  return meaningfulAttributeName(attributeName) ?? "Options";
}

const HTML_ENTITIES: Record<string, string> = {
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  apos: "'",
  nbsp: " ",
  reg: "®",
  trade: "™",
  copy: "©",
  deg: "°",
  ndash: "–",
  mdash: "—",
};

function decodeHtmlEntities(text: string): string {
  return text.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (match, entity: string) => {
    if (entity[0] === "#") {
      const code =
        entity[1] === "x" || entity[1] === "X"
          ? Number.parseInt(entity.slice(2), 16)
          : Number.parseInt(entity.slice(1), 10);
      return Number.isFinite(code) ? String.fromCodePoint(code) : match;
    }
    return HTML_ENTITIES[entity.toLowerCase()] ?? match;
  });
}

function htmlToText(html: string): string {
  return decodeHtmlEntities(
    html.replace(/<br\s*\/?>/gi, " ").replace(/<[^>]*>/g, " "),
  )
    .replace(/\s+/g, " ")
    .trim();
}

export function htmlMentions(html: string | null | undefined, text: string): boolean {
  if (!html) return false;
  const haystack = htmlToText(html).toLowerCase().replace(/\s+/g, " ");
  return haystack.includes(text.toLowerCase().replace(/\s+/g, " ").trim());
}

function comparableText(text: string): string {
  return text
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim()
    .replace(/[\s.,;:!?·•\-–—]+$/u, "");
}

function withoutTrailingGroups(text: string): string {
  return text.replace(/(\s*\([^()]*\))+\s*$/, "").trim();
}

function comparableTokens(text: string): string[] {
  return comparableText(text)
    .replace(/[®™©]/g, "")
    .split(/[^\p{L}\p{N}]+/u)
    .filter(Boolean);
}

const MAX_REPEATED_LINE_WORDS = 16;

export type DescriptionContext = {
  sku?: string | null;
  title?: string | null;
  optionLabel?: string | null;
  packaging?: string | null;
  sellingUnit?: string | null;
};

function createRepetitionCheck(context: DescriptionContext) {
  const sources = [
    context.sku,
    context.title,
    context.optionLabel,
    context.packaging,
  ]
    .map((value) => value?.trim())
    .filter((value): value is string => Boolean(value));

  const exact = new Set(
    sources.flatMap((source) => [
      comparableText(source),
      comparableText(withoutTrailingGroups(source)),
    ]),
  );
  const vocabulary = new Set(sources.flatMap(comparableTokens));

  return (text: string): boolean => {
    if (
      exact.has(comparableText(text)) ||
      exact.has(comparableText(withoutTrailingGroups(text)))
    ) {
      return true;
    }

    if (
      (context.packaging || context.sellingUnit) &&
      UNIT_CODE_LINE.test(text.toUpperCase())
    ) {
      return true;
    }

    const tokens = comparableTokens(text);
    if (tokens.length === 0 || tokens.length > MAX_REPEATED_LINE_WORDS) return false;
    const unknown = tokens.filter(
      (token) =>
        !vocabulary.has(token) &&
        !(token.endsWith("s") && vocabulary.has(token.slice(0, -1))) &&
        !vocabulary.has(`${token}s`),
    ).length;
    return unknown === 0;
  };
}

const BLOCK_TAG = /<(p|li|ul|ol|table|h[1-6]|div|blockquote|dl)\b/i;

export function meaningfulDescriptionHtml(
  html: string | null | undefined,
  context: DescriptionContext,
): string | null {
  if (!html || !htmlToText(html)) return null;

  const isRepeated = createRepetitionCheck(context);
  const keepLine = (line: string) => {
    const text = htmlToText(line);
    return text !== "" && !isRepeated(text);
  };

  let result: string;

  if (!BLOCK_TAG.test(html)) {
    result = html
      .split(/<br\s*\/?>|\r?\n/i)
      .filter(keepLine)
      .map((line) => `<p>${line.trim()}</p>`)
      .join("\n");
  } else {
    result = html
      .split(/(<table\b[\s\S]*?<\/table>)/i)
      .map((segment) =>
        /^<table\b/i.test(segment)
          ? segment
          : segment
              .replace(
                /(<p\b[^>]*>)([\s\S]*?)(<\/p>)/gi,
                (match, open: string, inner: string, close: string) => {
                  const lines = inner.split(/<br\s*\/?>/i);
                  const kept = lines.filter(keepLine);
                  if (kept.length === 0) return "";
                  if (kept.length === lines.length) return match;
                  return `${open}${kept.map((line) => line.trim()).join("<br>")}${close}`;
                },
              )
              .replace(/<li\b[^>]*>([\s\S]*?)<\/li>/gi, (match, inner: string) =>
                keepLine(inner) ? match : "",
              )
              .replace(/<(ul|ol)\b[^>]*>\s*<\/\1>/gi, ""),
      )
      .join("")
      .trim();
  }

  return htmlToText(result) ? result : null;
}

export function getDistinctOptionLabels(labels: string[]): string[] {
  if (labels.length < 2) return [...labels];

  const words = labels.map((label) => label.trim().split(/\s+/));
  const first = words[0];
  const shortest = Math.min(...words.map((list) => list.length));

  let prefix = 0;
  while (
    prefix < shortest - 1 &&
    words.every((list) => list[prefix] === first[prefix])
  ) {
    prefix += 1;
  }

  let suffix = 0;
  while (
    suffix < shortest - 1 - prefix &&
    words.every(
      (list) =>
        list[list.length - 1 - suffix] === first[first.length - 1 - suffix],
    )
  ) {
    suffix += 1;
  }

  if (
    (prefix === 0 && suffix === 0) ||
    words.every((list) => list.join(" ") === first.join(" "))
  ) {
    return [...labels];
  }

  return words.map((list, index) => {
    const distinct = list
      .slice(prefix, list.length - suffix)
      .join(" ")
      .replace(/^[\s,;:·\-–—/]+|[\s,;:·\-–—/]+$/g, "");
    return distinct || labels[index];
  });
}

export function pickDefaultVariation(
  variations: ProductVariation[],
  defaults: { selectedSkuId?: string | null; sku?: string | null },
): ProductVariation | null {
  if (defaults.selectedSkuId) {
    const selected = variations.find(
      (variation) => variation.skuId === defaults.selectedSkuId,
    );
    if (selected) return selected;
  }

  if (defaults.sku) {
    const matching = variations.find(
      (variation) => variation.sku === defaults.sku,
    );
    if (matching) return matching;
  }

  return variations[0] ?? null;
}

export function isListedCategory(category: { slug: string }): boolean {
  const slug = category.slug.trim().toLowerCase();
  return slug !== "uncategorized" && !slug.endsWith("-filter-group");
}

function normalizedHtml(html: string | null | undefined): string {
  return (html ?? "").replace(/>\s+</g, "><").replace(/\s+/g, " ").trim();
}

export type ProductDetailsContent = {
  sharedHtml: string | null;
  variantHtml: string | null;
};

export function resolveProductDetails(
  product: {
    title: string;
    sku: string | null;
    packaging?: string | null;
    sellingUnit?: string | null;
    descriptionHtml: string | null;
    variations: ProductVariation[];
  },
  variation: ProductVariation | null,
): ProductDetailsContent {
  if (!variation) {
    return {
      sharedHtml: meaningfulDescriptionHtml(product.descriptionHtml, {
        sku: product.sku,
        title: product.title,
        packaging: product.packaging,
        sellingUnit: product.sellingUnit,
      }),
      variantHtml: null,
    };
  }

  const optionLabel = getVariationOptionLabel(variation);
  const variantHtml = meaningfulDescriptionHtml(variation.descriptionHtml, {
    sku: variation.sku,
    title: product.title,
    optionLabel,
    packaging: variation.packaging,
    sellingUnit: variation.sellingUnit,
  });

  const productHtml = normalizedHtml(product.descriptionHtml);
  const reusedVariantCopy =
    productHtml !== "" &&
    product.variations.some(
      (candidate) => normalizedHtml(candidate.descriptionHtml) === productHtml,
    );

  if (!productHtml || reusedVariantCopy) {
    return { sharedHtml: variantHtml, variantHtml: null };
  }

  const sharedHtml = meaningfulDescriptionHtml(product.descriptionHtml, {
    sku: variation.sku,
    title: product.title,
    optionLabel,
    packaging: variation.packaging,
    sellingUnit: variation.sellingUnit,
  });

  if (!sharedHtml) return { sharedHtml: variantHtml, variantHtml: null };

  return {
    sharedHtml,
    variantHtml:
      variantHtml && normalizedHtml(variantHtml) !== normalizedHtml(sharedHtml)
        ? variantHtml
        : null,
  };
}
