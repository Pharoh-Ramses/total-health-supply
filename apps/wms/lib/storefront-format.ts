export type CatalogRule =
  | { kind: "all" }
  | { kind: "filtered"; brandSlugs: string[]; categorySlugs: string[] }
  | { kind: "curated" };

export type PricingRule =
  | { kind: "manual" }
  | {
      kind: "cost_markup";
      markupPercent: number;
      roundToCents?: number;
      minMarginPercent?: number;
    }
  | {
      kind: "retail_discount";
      discountPercent: number;
      roundToCents?: number;
      minMarginPercent?: number;
    }
  | { kind: "match_ths_retail" };

export type OfferReason =
  | "paused"
  | "inactive_sku"
  | "distribution_class"
  | "sku_include"
  | "sku_exclude"
  | "product_include"
  | "product_exclude"
  | "rule_all"
  | "rule_filtered"
  | "rule_curated";

export type PricingPreviewSample = {
  cost: number;
  thsRetailPrice: number;
};

export type PricingPreview =
  | {
      kind: "manual";
      price: null;
      marginPercent: null;
      floorApplied: false;
      note: string;
    }
  | {
      kind: "invalid";
      price: null;
      marginPercent: null;
      floorApplied: false;
      note: string;
    }
  | {
      kind: "computed";
      price: number;
      marginPercent: number | null;
      floorApplied: boolean;
      note: string;
    };

export const DEFAULT_PRICING_SAMPLE: PricingPreviewSample = {
  cost: 10,
  thsRetailPrice: 20,
};

const SLUG_PATTERN = /^[a-z0-9](?:[a-z0-9-]{0,62}[a-z0-9])?$/;

export function suggestStorefrontSlug(name: string): string {
  const collapsed = name
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
  return collapsed.slice(0, 64).replace(/-+$/g, "");
}

export function isValidStorefrontSlug(slug: string): boolean {
  return SLUG_PATTERN.test(slug.trim().toLowerCase());
}

export function formatCatalogRuleSummary(rule: CatalogRule): string {
  switch (rule.kind) {
    case "all":
      return "All eligible";
    case "curated":
      return "Curated";
    case "filtered": {
      const brands = rule.brandSlugs.length;
      const categories = rule.categorySlugs.length;
      if (brands === 0 && categories === 0) {
        return "Filtered (0 brands, 0 categories)";
      }
      const parts: string[] = [];
      if (brands > 0) {
        parts.push(`${brands} ${brands === 1 ? "brand" : "brands"}`);
      }
      if (categories > 0) {
        parts.push(
          `${categories} ${categories === 1 ? "category" : "categories"}`,
        );
      }
      return `Filtered (${parts.join(", ")})`;
    }
  }
}

export function formatPercent(value: number): string {
  return String(Math.round(value * 100) / 100);
}

export function formatCentsEnding(cents: number): string {
  return `.${String(cents).padStart(2, "0")}`;
}

export function formatPricingRuleSummary(rule: PricingRule): string {
  switch (rule.kind) {
    case "manual":
      return "Manual";
    case "match_ths_retail":
      return "Match THS retail";
    case "cost_markup":
      return `Cost + ${formatPercent(rule.markupPercent)}%`;
    case "retail_discount":
      return `THS retail − ${formatPercent(rule.discountPercent)}%`;
  }
}

export function formatPricingRuleModifiers(rule: PricingRule): string[] {
  if (rule.kind !== "cost_markup" && rule.kind !== "retail_discount") {
    return [];
  }
  const modifiers: string[] = [];
  if (rule.roundToCents !== undefined) {
    modifiers.push(`End in ${formatCentsEnding(rule.roundToCents)}`);
  }
  if (rule.minMarginPercent !== undefined && rule.minMarginPercent > 0) {
    modifiers.push(`Min ${formatPercent(rule.minMarginPercent)}% margin`);
  }
  return modifiers;
}

function roundCents(amount: number): number {
  if (!Number.isFinite(amount) || amount <= 0) return 0;
  return Math.round(amount * 100) / 100;
}

function ceilCents(amount: number): number {
  if (!Number.isFinite(amount) || amount <= 0) return 0;
  return Math.ceil(amount * 100 - 1e-9) / 100;
}

function applyRoundToCents(amount: number, roundToCents?: number): number {
  if (!Number.isFinite(amount) || amount <= 0) return 0;
  if (
    roundToCents === undefined ||
    !Number.isInteger(roundToCents) ||
    roundToCents < 0 ||
    roundToCents > 99
  ) {
    return roundCents(amount);
  }
  const minCents = Math.ceil(amount * 100 - 1e-9);
  const dollars = Math.floor(minCents / 100);
  const cents = minCents % 100;
  const targetDollars = cents <= roundToCents ? dollars : dollars + 1;
  return (targetDollars * 100 + roundToCents) / 100;
}

function marginFloor(
  cost: number,
  minMarginPercent: number | undefined,
): number | null {
  if (
    !Number.isFinite(cost) ||
    cost <= 0 ||
    minMarginPercent === undefined ||
    !Number.isFinite(minMarginPercent) ||
    minMarginPercent <= 0 ||
    minMarginPercent >= 100
  ) {
    return null;
  }
  return cost / (1 - minMarginPercent / 100);
}

function marginPercentOf(price: number, cost: number): number | null {
  if (!Number.isFinite(cost) || cost < 0 || price <= 0) return null;
  return Math.round(((price - cost) / price) * 1000) / 10;
}

function validateFormulaModifiers(rule: {
  roundToCents?: number;
  minMarginPercent?: number;
}): string | null {
  if (
    rule.roundToCents !== undefined &&
    (!Number.isInteger(rule.roundToCents) ||
      rule.roundToCents < 0 ||
      rule.roundToCents > 99)
  ) {
    return "Cents rounding must be a whole number from 0 to 99.";
  }
  if (
    rule.minMarginPercent !== undefined &&
    (!Number.isFinite(rule.minMarginPercent) ||
      rule.minMarginPercent < 0 ||
      rule.minMarginPercent >= 100)
  ) {
    return "Minimum margin must be greater than 0 and less than 100%.";
  }
  return null;
}

export function previewPricingRule(
  rule: PricingRule,
  sample: PricingPreviewSample = DEFAULT_PRICING_SAMPLE,
): PricingPreview {
  if (rule.kind === "manual") {
    return {
      kind: "manual",
      price: null,
      marginPercent: null,
      floorApplied: false,
      note: "Retail prices are set individually per SKU below.",
    };
  }

  if (rule.kind === "match_ths_retail") {
    const price = roundCents(sample.thsRetailPrice);
    return {
      kind: "computed",
      price,
      marginPercent: marginPercentOf(price, sample.cost),
      floorApplied: false,
      note: "Matches the active THS retail price.",
    };
  }

  const modifierError = validateFormulaModifiers(rule);
  if (modifierError) {
    return {
      kind: "invalid",
      price: null,
      marginPercent: null,
      floorApplied: false,
      note: modifierError,
    };
  }

  let raw: number;
  if (rule.kind === "cost_markup") {
    if (!Number.isFinite(rule.markupPercent) || rule.markupPercent < 0) {
      return {
        kind: "invalid",
        price: null,
        marginPercent: null,
        floorApplied: false,
        note: "Markup percentage must be zero or greater.",
      };
    }
    raw = Math.max(0, sample.cost * (1 + rule.markupPercent / 100));
  } else {
    if (
      !Number.isFinite(rule.discountPercent) ||
      rule.discountPercent < 0 ||
      rule.discountPercent > 100
    ) {
      return {
        kind: "invalid",
        price: null,
        marginPercent: null,
        floorApplied: false,
        note: "Discount percentage must be between 0 and 100%.",
      };
    }
    raw = Math.max(0, sample.thsRetailPrice * (1 - rule.discountPercent / 100));
  }

  const floor = marginFloor(sample.cost, rule.minMarginPercent);
  const floorApplied = floor !== null && floor > raw + 1e-9;
  const price =
    rule.roundToCents !== undefined
      ? applyRoundToCents(floor !== null ? Math.max(raw, floor) : raw, rule.roundToCents)
      : floor !== null
        ? Math.max(roundCents(raw), ceilCents(floor))
        : roundCents(raw);

  const notes: string[] = [];
  if (floorApplied && rule.minMarginPercent !== undefined) {
    notes.push(`Raised to ${formatPercent(rule.minMarginPercent)}% margin floor.`);
  }
  if (rule.roundToCents !== undefined) {
    notes.push(`Rounded up to ${formatCentsEnding(rule.roundToCents)}.`);
  }

  return {
    kind: "computed",
    price,
    marginPercent: marginPercentOf(price, sample.cost),
    floorApplied,
    note: notes.join(" ") || "Calculated directly from the formula.",
  };
}

export function formatOfferReason(reason: OfferReason): string {
  switch (reason) {
    case "paused":
      return "Blocked: storefront paused";
    case "inactive_sku":
      return "Blocked: inactive SKU";
    case "distribution_class":
      return "Blocked: distribution eligibility";
    case "sku_include":
      return "Included by SKU override";
    case "sku_exclude":
      return "Excluded by SKU override";
    case "product_include":
      return "Included by product override";
    case "product_exclude":
      return "Excluded by product override";
    case "rule_all":
      return "Included by all-eligible rule";
    case "rule_filtered":
      return "Decided by brand & category rule";
    case "rule_curated":
      return "Not included in curated catalog";
  }
}

export function isBlockedOfferReason(reason: OfferReason): boolean {
  return (
    reason === "paused" ||
    reason === "inactive_sku" ||
    reason === "distribution_class"
  );
}

export function formatPriceRange(
  min: number | null,
  max: number | null,
): string {
  if (min === null && max === null) return "—";
  const format = (amount: number) =>
    amount.toLocaleString("en-US", { style: "currency", currency: "USD" });
  if (min === null) return format(max!);
  if (max === null || min === max) return format(min);
  return `${format(min)} – ${format(max)}`;
}

export function parseNonNegativeInput(
  raw: string,
): number | null | "invalid" {
  const trimmed = raw.trim();
  if (trimmed === "") return null;
  const parsed = Number(trimmed);
  if (!Number.isFinite(parsed) || parsed < 0) return "invalid";
  return parsed;
}
