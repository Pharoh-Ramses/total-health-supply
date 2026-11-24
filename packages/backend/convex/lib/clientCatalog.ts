import { v, type Infer } from "convex/values";

import { canListDistributionClass, type DistributionClass } from "./domain";

export const catalogRuleV = v.union(
  v.object({ kind: v.literal("all") }),
  v.object({
    kind: v.literal("filtered"),
    brandSlugs: v.array(v.string()),
    categorySlugs: v.array(v.string()),
  }),
  v.object({ kind: v.literal("curated") }),
);
export type CatalogRule = Infer<typeof catalogRuleV>;

export const pricingRuleV = v.union(
  v.object({ kind: v.literal("manual") }),
  v.object({
    kind: v.literal("cost_markup"),
    markupPercent: v.number(),
    roundToCents: v.optional(v.number()),
    minMarginPercent: v.optional(v.number()),
  }),
  v.object({
    kind: v.literal("retail_discount"),
    discountPercent: v.number(),
    roundToCents: v.optional(v.number()),
    minMarginPercent: v.optional(v.number()),
  }),
  v.object({ kind: v.literal("match_ths_retail") }),
);
export type PricingRule = Infer<typeof pricingRuleV>;

export const overrideDecisionV = v.union(
  v.literal("include"),
  v.literal("exclude"),
);
export type OverrideDecision = Infer<typeof overrideDecisionV>;

export const priceSourceV = v.union(
  v.literal("override"),
  v.literal("rule"),
  v.literal("fallback"),
);
export type PriceSource = Infer<typeof priceSourceV>;

export const convergenceStateV = v.union(
  v.literal("idle"),
  v.literal("running"),
);
export type ConvergenceState = Infer<typeof convergenceStateV>;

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

export type OfferDecision = {
  offered: boolean;
  reason: OfferReason;
};

export type EvaluateClientOfferInput = {
  client: {
    status: "active" | "paused";
    listsOtc: boolean;
    listsProviderOnly: boolean;
    catalogRule?: CatalogRule | null;
  };
  sku: {
    status: "active" | "draft" | "archived";
    distributionClass: DistributionClass;
  };
  skuBrandSlug?: string;
  skuCategorySlugs?: readonly string[];
  productOverride?: OverrideDecision | null;
  skuOverride?: OverrideDecision | null;
};

export type PriceBlockedReason = "missing_cost" | "missing_ths_retail";

export type ResolvedPrice = {
  price: number;
  source: PriceSource;
  blockedReason?: PriceBlockedReason;
};

export type ResolveStorefrontPriceInput = {
  pricingRule?: PricingRule | null;
  manualOverride?: number | null;
  cost?: number | null;
  thsRetailPrice?: number | null;
  fallbackPrice?: number | null;
};

export function roundCents(amount: number): number {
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
  cost: number | null | undefined,
  minMarginPercent: number | undefined,
): number | null {
  if (
    cost == null ||
    !Number.isFinite(cost) ||
    cost <= 0 ||
    minMarginPercent == null ||
    !Number.isFinite(minMarginPercent) ||
    minMarginPercent <= 0 ||
    minMarginPercent >= 100
  ) {
    return null;
  }
  return cost / (1 - minMarginPercent / 100);
}

function finalizeFormulaPrice(
  raw: number,
  floor: number | null,
  targetCents: number | undefined,
): number {
  if (targetCents !== undefined) {
    const target = floor !== null ? Math.max(raw, floor) : raw;
    return applyRoundToCents(target, targetCents);
  }
  const roundedRaw = roundCents(raw);
  return floor !== null ? Math.max(roundedRaw, ceilCents(floor)) : roundedRaw;
}

function cleanSlugs(slugs: readonly string[]): string[] {
  const unique = new Set<string>();
  for (const raw of slugs) {
    const clean = raw.trim().toLowerCase();
    if (clean) unique.add(clean);
  }
  return [...unique].sort((a, b) => a.localeCompare(b));
}

export function normalizeCatalogRule(rule: CatalogRule): CatalogRule {
  if (rule.kind !== "filtered") return { kind: rule.kind };
  return {
    kind: "filtered",
    brandSlugs: cleanSlugs(rule.brandSlugs),
    categorySlugs: cleanSlugs(rule.categorySlugs),
  };
}

export function validatePricingRule(
  rule: PricingRule,
): { ok: true; rule: PricingRule } | { ok: false; code: string; message: string } {
  if (rule.kind === "manual" || rule.kind === "match_ths_retail") {
    return { ok: true, rule: { kind: rule.kind } };
  }

  if (
    rule.roundToCents !== undefined &&
    (!Number.isInteger(rule.roundToCents) ||
      rule.roundToCents < 0 ||
      rule.roundToCents > 99)
  ) {
    return {
      ok: false,
      code: "invalid_rounding",
      message: "Cents rounding must be a whole number from 0 to 99.",
    };
  }

  let minMarginPercent = rule.minMarginPercent;
  if (minMarginPercent !== undefined) {
    if (
      !Number.isFinite(minMarginPercent) ||
      minMarginPercent < 0 ||
      minMarginPercent >= 100
    ) {
      return {
        ok: false,
        code: "invalid_margin",
        message: "Minimum margin must be greater than 0 and less than 100%.",
      };
    }
    if (minMarginPercent === 0) minMarginPercent = undefined;
  }

  if (rule.kind === "cost_markup") {
    if (!Number.isFinite(rule.markupPercent) || rule.markupPercent < 0) {
      return {
        ok: false,
        code: "invalid_markup",
        message: "Markup percentage must be zero or greater.",
      };
    }
    return {
      ok: true,
      rule: {
        kind: "cost_markup",
        markupPercent: rule.markupPercent,
        ...(rule.roundToCents !== undefined
          ? { roundToCents: rule.roundToCents }
          : {}),
        ...(minMarginPercent !== undefined ? { minMarginPercent } : {}),
      },
    };
  }

  if (
    !Number.isFinite(rule.discountPercent) ||
    rule.discountPercent < 0 ||
    rule.discountPercent > 100
  ) {
    return {
      ok: false,
      code: "invalid_discount",
      message: "Discount percentage must be between 0 and 100%.",
    };
  }
  return {
    ok: true,
    rule: {
      kind: "retail_discount",
      discountPercent: rule.discountPercent,
      ...(rule.roundToCents !== undefined
        ? { roundToCents: rule.roundToCents }
        : {}),
      ...(minMarginPercent !== undefined ? { minMarginPercent } : {}),
    },
  };
}

export function evaluateClientOffer(
  input: EvaluateClientOfferInput,
): OfferDecision {
  const { client, sku } = input;
  if (client.status !== "active") {
    return { offered: false, reason: "paused" };
  }
  if (sku.status !== "active") {
    return { offered: false, reason: "inactive_sku" };
  }
  if (
    !canListDistributionClass(sku.distributionClass, {
      listsOtc: client.listsOtc,
      listsProviderOnly: client.listsProviderOnly,
      kind: "client_storefront",
    }).ok
  ) {
    return { offered: false, reason: "distribution_class" };
  }

  if (input.skuOverride === "include") {
    return { offered: true, reason: "sku_include" };
  }
  if (input.skuOverride === "exclude") {
    return { offered: false, reason: "sku_exclude" };
  }
  if (input.productOverride === "include") {
    return { offered: true, reason: "product_include" };
  }
  if (input.productOverride === "exclude") {
    return { offered: false, reason: "product_exclude" };
  }

  const rule = client.catalogRule ?? { kind: "all" };
  if (rule.kind === "all") {
    return { offered: true, reason: "rule_all" };
  }
  if (rule.kind === "curated") {
    return { offered: false, reason: "rule_curated" };
  }

  if (rule.brandSlugs.length === 0 && rule.categorySlugs.length === 0) {
    return { offered: false, reason: "rule_filtered" };
  }
  const brandMatch =
    rule.brandSlugs.length === 0 ||
    (input.skuBrandSlug !== undefined &&
      input.skuBrandSlug !== "" &&
      rule.brandSlugs.includes(input.skuBrandSlug));
  const categoryMatch =
    rule.categorySlugs.length === 0 ||
    (input.skuCategorySlugs ?? []).some((slug) =>
      rule.categorySlugs.includes(slug),
    );
  return { offered: brandMatch && categoryMatch, reason: "rule_filtered" };
}

export function resolveStorefrontPrice(
  input: ResolveStorefrontPriceInput,
): ResolvedPrice {
  if (input.manualOverride != null) {
    return {
      price: roundCents(input.manualOverride),
      source: "override",
    };
  }

  const rule = input.pricingRule ?? { kind: "manual" };

  if (rule.kind === "manual") {
    return {
      price: roundCents(input.fallbackPrice ?? 0),
      source: "fallback",
    };
  }

  if (rule.kind === "match_ths_retail") {
    if (
      input.thsRetailPrice != null &&
      Number.isFinite(input.thsRetailPrice) &&
      input.thsRetailPrice > 0
    ) {
      return {
        price: roundCents(input.thsRetailPrice),
        source: "rule",
      };
    }
    return {
      price: 0,
      source: "rule",
      blockedReason: "missing_ths_retail",
    };
  }

  if (rule.kind === "cost_markup") {
    if (input.cost == null || !Number.isFinite(input.cost) || input.cost <= 0) {
      return {
        price: 0,
        source: "rule",
        blockedReason: "missing_cost",
      };
    }
    const raw = Math.max(0, input.cost * (1 + rule.markupPercent / 100));
    const floor = marginFloor(input.cost, rule.minMarginPercent);
    return {
      price: finalizeFormulaPrice(raw, floor, rule.roundToCents),
      source: "rule",
    };
  }

  if (
    input.thsRetailPrice == null ||
    !Number.isFinite(input.thsRetailPrice) ||
    input.thsRetailPrice <= 0
  ) {
    return {
      price: 0,
      source: "rule",
      blockedReason: "missing_ths_retail",
    };
  }
  const raw = Math.max(
    0,
    input.thsRetailPrice * (1 - rule.discountPercent / 100),
  );
  const floor = marginFloor(input.cost, rule.minMarginPercent);
  return {
    price: finalizeFormulaPrice(raw, floor, rule.roundToCents),
    source: "rule",
  };
}

export function marginPercentOf(
  price: number,
  cost: number | null | undefined,
): number | null {
  if (cost == null || !Number.isFinite(cost) || cost < 0 || price <= 0) {
    return null;
  }
  return Math.round(((price - cost) / price) * 1000) / 10;
}
