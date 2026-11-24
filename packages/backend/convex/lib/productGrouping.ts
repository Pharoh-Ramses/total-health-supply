const NAMED_ENTITIES: Record<string, string> = {
  amp: "&",
  quot: '"',
  apos: "'",
  lt: "<",
  gt: ">",
  nbsp: " ",
  ndash: "\u2013",
  mdash: "\u2014",
  reg: "\u00AE",
  trade: "\u2122",
  deg: "\u00B0",
  times: "\u00D7",
  copy: "\u00A9",
  hellip: "\u2026",
  lsquo: "\u2018",
  rsquo: "\u2019",
  ldquo: "\u201C",
  rdquo: "\u201D",
  frac12: "\u00BD",
  frac14: "\u00BC",
  frac34: "\u00BE",
};

const ENTITY_RE = /&(#x[0-9a-f]+|#\d+|[a-z0-9]+);/gi;

const TRAILING_UOM_RE =
  /\s*\((ea|bx|cs|pk|pr|bg|rl|ct|dz|kt|st|tb|bt|vl|jr|tr|cn|tu|pd|ca|pc|sp|sh|each|box|case|pack|pair|pkg|bag|roll|tray|bottle|vial|tube|kit|set|dozen|can|jar|carton|pouch|pad)\)\s*$/i;

const PURE_CODE_RE = /^[A-Z0-9._\-/]+$/i;
const LEADING_ITEM_CODE_RE = /^(?=[A-Z0-9._\-/]*\d)[A-Z0-9._\-/]{2,20}$/i;
const MEASUREMENT_TOKEN_RE =
  /^(?:\d+\/\d+|\d+(?:\.\d+)?(?:ml|l|mg|g|kg|oz|lb|cc|mm|cm|in|ft|ga|fr|mmhg|%|x\d+(?:\.\d+)?))$/i;

const MAX_VARIANT_LABEL = 100;

export function decodeHtmlEntities(value: string): string {
  return value.replace(ENTITY_RE, (match, token: string) => {
    if (token[0] === "#") {
      const hex = token[1]?.toLowerCase() === "x";
      const codePoint = Number.parseInt(
        hex ? token.slice(2) : token.slice(1),
        hex ? 16 : 10,
      );
      if (codePoint === 160) return " ";
      if (Number.isInteger(codePoint) && codePoint > 0 && codePoint <= 0x10ffff) {
        try {
          return String.fromCodePoint(codePoint);
        } catch {
          return match;
        }
      }
      return match;
    }
    return NAMED_ENTITIES[token.toLowerCase()] ?? match;
  });
}

export function slugify(value: string): string {
  return value
    .toLowerCase()
    .replace(/&/g, "and")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 80);
}

export function brandSlug(brand: string | undefined | null): string {
  if (!brand?.trim()) return "";
  return slugify(brand);
}

function collapseSpace(value: string): string {
  return value.replace(/\s+/g, " ").trim();
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

export function stripTrailingUom(title: string): {
  baseTitle: string;
  uom: string | null;
} {
  const normalized = collapseSpace(decodeHtmlEntities(title));
  const match = TRAILING_UOM_RE.exec(normalized);
  if (!match) return { baseTitle: normalized, uom: null };
  const stripped = collapseSpace(normalized.slice(0, match.index));
  return {
    baseTitle: stripped || normalized,
    uom: match[1] ? match[1].toUpperCase() : null,
  };
}

function isCodeOnlyLine(line: string, skuLower: string): boolean {
  if (skuLower && line.toLowerCase() === skuLower) return true;
  return line.length <= 20 && !/\s/.test(line) && PURE_CODE_RE.test(line);
}

function stripLeadingCode(line: string, sku: string): string {
  let result = line;
  if (sku) {
    const skuPrefix = new RegExp(
      `^${escapeRegExp(sku)}(?:\\s+|\\s*[:\\u2013\\u2014-]\\s+)`,
      "i",
    );
    const afterSku = result.replace(skuPrefix, "").trim();
    if (afterSku) result = afterSku;
  }
  const spaceIdx = result.indexOf(" ");
  if (spaceIdx > 0) {
    const first = result.slice(0, spaceIdx);
    const rest = result.slice(spaceIdx + 1).trim();
    if (
      rest.length > 0 &&
      LEADING_ITEM_CODE_RE.test(first) &&
      !MEASUREMENT_TOKEN_RE.test(first)
    ) {
      result = rest;
    }
  }
  return result;
}

function extractDescriptionLabel(
  description: string | undefined,
  sku: string,
): string | null {
  if (!description?.trim()) return null;
  const lines = description
    .replace(/<(?:br\s*\/?|\/p|\/div|\/li|\/tr)\s*>/gi, "\n")
    .split(/\r?\n/)
    .map((line) => collapseSpace(decodeHtmlEntities(line.replace(/<[^>]*>/g, " "))))
    .filter((line) => line.length > 0);
  if (lines.length === 0) return null;

  const skuLower = sku.toLowerCase();
  const descriptive = lines.find((line) => !isCodeOnlyLine(line, skuLower));
  const chosen =
    descriptive ?? lines.find((line) => line.toLowerCase() !== skuLower);
  if (!chosen) return null;

  const cleaned = collapseSpace(stripLeadingCode(chosen, sku));
  return cleaned || null;
}

function formatVariantLabel(
  raw: string | null,
  uom: string | null,
  fallbackSku: string,
): string {
  if (!raw) return fallbackSku;
  const clean = collapseSpace(raw);
  if (!clean) return fallbackSku;
  if (!uom) return clean.slice(0, MAX_VARIANT_LABEL).trim() || fallbackSku;

  const upperUom = uom.toUpperCase();
  const mentionsUom = new RegExp(
    `(?:^|[^a-z0-9])${escapeRegExp(upperUom)}(?:$|[^a-z0-9])`,
    "i",
  ).test(clean);
  if (mentionsUom) {
    return clean.slice(0, MAX_VARIANT_LABEL).trim() || fallbackSku;
  }

  const suffix = ` (${upperUom})`;
  const maxBody = Math.max(1, MAX_VARIANT_LABEL - suffix.length);
  const body = clean.slice(0, maxBody).trim();
  return body ? `${body}${suffix}` : fallbackSku;
}

export function productGroupSpec(input: {
  sku: string;
  title: string;
  brand?: string;
  description?: string;
  wooParentId?: number;
  variantLabel?: string;
}): {
  groupKey: string;
  baseTitle: string;
  variantLabel: string;
} {
  const sku = input.sku.trim();
  const decodedTitle = collapseSpace(decodeHtmlEntities(input.title));
  const explicitLabel = input.variantLabel?.trim();

  if (input.wooParentId !== undefined) {
    const enDash = " \u2013 ";
    const splitAt = decodedTitle.indexOf(enDash);
    let baseTitle: string;
    let wooHint: string | null = null;
    let uom: string | null = null;

    if (splitAt !== -1) {
      const left = decodedTitle.slice(0, splitAt).trim();
      const right = decodedTitle.slice(splitAt + enDash.length).trim();
      baseTitle = stripTrailingUom(left).baseTitle || left || decodedTitle || sku;
      wooHint = right || null;
    } else {
      const stripped = stripTrailingUom(decodedTitle);
      baseTitle = stripped.baseTitle || decodedTitle || sku;
      uom = stripped.uom;
    }

    const label = explicitLabel
      ? explicitLabel.slice(0, MAX_VARIANT_LABEL)
      : wooHint
        ? wooHint.slice(0, MAX_VARIANT_LABEL)
        : formatVariantLabel(
            extractDescriptionLabel(input.description, sku),
            uom,
            sku,
          );

    return {
      groupKey: `woo:${input.wooParentId}`,
      baseTitle,
      variantLabel: label || sku,
    };
  }

  const { baseTitle: strippedTitle, uom } = stripTrailingUom(decodedTitle);
  const baseTitle = strippedTitle || decodedTitle || sku;
  const groupKey = `title:${baseTitle.toLowerCase()}::${brandSlug(input.brand)}`;

  const variantLabel = explicitLabel
    ? explicitLabel.slice(0, MAX_VARIANT_LABEL)
    : formatVariantLabel(
        extractDescriptionLabel(input.description, sku),
        uom,
        sku,
      );

  return {
    groupKey,
    baseTitle,
    variantLabel: variantLabel || sku,
  };
}
