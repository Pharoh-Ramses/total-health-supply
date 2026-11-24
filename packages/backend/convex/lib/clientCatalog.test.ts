import { describe, expect, test } from "vitest";

import {
  evaluateClientOffer,
  marginPercentOf,
  normalizeCatalogRule,
  resolveStorefrontPrice,
  validatePricingRule,
} from "./clientCatalog";

const activeClient = {
  status: "active" as const,
  listsOtc: true,
  listsProviderOnly: false,
};

const activeOtcSku = {
  status: "active" as const,
  distributionClass: "otc" as const,
};

describe("evaluateClientOffer", () => {
  test("hard guardrails cannot be overridden by product or SKU includes", () => {
    expect(
      evaluateClientOffer({
        client: { ...activeClient, status: "paused" },
        sku: activeOtcSku,
        productOverride: "include",
        skuOverride: "include",
      }),
    ).toEqual({ offered: false, reason: "paused" });

    expect(
      evaluateClientOffer({
        client: activeClient,
        sku: { ...activeOtcSku, status: "draft" },
        productOverride: "include",
        skuOverride: "include",
      }),
    ).toEqual({ offered: false, reason: "inactive_sku" });

    expect(
      evaluateClientOffer({
        client: activeClient,
        sku: { ...activeOtcSku, status: "archived" },
        skuOverride: "include",
      }),
    ).toEqual({ offered: false, reason: "inactive_sku" });

    expect(
      evaluateClientOffer({
        client: activeClient,
        sku: { status: "active", distributionClass: "provider_only" },
        productOverride: "include",
        skuOverride: "include",
      }),
    ).toEqual({ offered: false, reason: "distribution_class" });

    expect(
      evaluateClientOffer({
        client: { ...activeClient, listsProviderOnly: true },
        sku: { status: "active", distributionClass: "unclassified" },
        skuOverride: "include",
      }),
    ).toEqual({ offered: false, reason: "distribution_class" });
  });

  test("precedence is skuOverride > productOverride > catalogRule", () => {
    const curatedClient = {
      ...activeClient,
      catalogRule: { kind: "curated" as const },
    };

    expect(
      evaluateClientOffer({
        client: curatedClient,
        sku: activeOtcSku,
      }),
    ).toEqual({ offered: false, reason: "rule_curated" });

    expect(
      evaluateClientOffer({
        client: curatedClient,
        sku: activeOtcSku,
        productOverride: "include",
      }),
    ).toEqual({ offered: true, reason: "product_include" });

    expect(
      evaluateClientOffer({
        client: curatedClient,
        sku: activeOtcSku,
        productOverride: "include",
        skuOverride: "exclude",
      }),
    ).toEqual({ offered: false, reason: "sku_exclude" });

    expect(
      evaluateClientOffer({
        client: activeClient,
        sku: activeOtcSku,
        productOverride: "exclude",
      }),
    ).toEqual({ offered: false, reason: "product_exclude" });

    expect(
      evaluateClientOffer({
        client: activeClient,
        sku: activeOtcSku,
        productOverride: "exclude",
        skuOverride: "include",
      }),
    ).toEqual({ offered: true, reason: "sku_include" });
  });

  test("defaults missing catalogRule to all", () => {
    expect(
      evaluateClientOffer({
        client: activeClient,
        sku: activeOtcSku,
      }),
    ).toEqual({ offered: true, reason: "rule_all" });
  });

  test("filtered rule handles empty filters, brand-only, category-only, and combined filters", () => {
    expect(
      evaluateClientOffer({
        client: {
          ...activeClient,
          catalogRule: { kind: "filtered", brandSlugs: [], categorySlugs: [] },
        },
        sku: activeOtcSku,
        skuBrandSlug: "bd",
        skuCategorySlugs: ["wound-care"],
      }),
    ).toEqual({ offered: false, reason: "rule_filtered" });

    expect(
      evaluateClientOffer({
        client: {
          ...activeClient,
          catalogRule: {
            kind: "filtered",
            brandSlugs: ["bd"],
            categorySlugs: [],
          },
        },
        sku: activeOtcSku,
        skuBrandSlug: "bd",
        skuCategorySlugs: [],
      }),
    ).toEqual({ offered: true, reason: "rule_filtered" });

    expect(
      evaluateClientOffer({
        client: {
          ...activeClient,
          catalogRule: {
            kind: "filtered",
            brandSlugs: ["bd"],
            categorySlugs: [],
          },
        },
        sku: activeOtcSku,
        skuBrandSlug: "hospira",
      }),
    ).toEqual({ offered: false, reason: "rule_filtered" });

    expect(
      evaluateClientOffer({
        client: {
          ...activeClient,
          catalogRule: {
            kind: "filtered",
            brandSlugs: [],
            categorySlugs: ["wound-care"],
          },
        },
        sku: activeOtcSku,
        skuBrandSlug: "ths",
        skuCategorySlugs: ["pharmacy", "wound-care"],
      }),
    ).toEqual({ offered: true, reason: "rule_filtered" });

    expect(
      evaluateClientOffer({
        client: {
          ...activeClient,
          catalogRule: {
            kind: "filtered",
            brandSlugs: ["bd"],
            categorySlugs: ["wound-care"],
          },
        },
        sku: activeOtcSku,
        skuBrandSlug: "bd",
        skuCategorySlugs: ["pharmacy"],
      }),
    ).toEqual({ offered: false, reason: "rule_filtered" });

    expect(
      evaluateClientOffer({
        client: {
          ...activeClient,
          catalogRule: {
            kind: "filtered",
            brandSlugs: ["bd"],
            categorySlugs: ["wound-care"],
          },
        },
        sku: activeOtcSku,
        skuBrandSlug: "bd",
        skuCategorySlugs: ["wound-care"],
      }),
    ).toEqual({ offered: true, reason: "rule_filtered" });
  });
});

describe("resolveStorefrontPrice", () => {
  test("explicit manualOverride always wins, including zero", () => {
    expect(
      resolveStorefrontPrice({
        pricingRule: { kind: "cost_markup", markupPercent: 50 },
        manualOverride: 19.994,
        cost: 10,
      }),
    ).toEqual({ price: 19.99, source: "override" });

    expect(
      resolveStorefrontPrice({
        pricingRule: { kind: "match_ths_retail" },
        manualOverride: 0,
        thsRetailPrice: 25,
      }),
    ).toEqual({ price: 0, source: "override" });
  });

  test("manual rule uses fallbackPrice or zero", () => {
    expect(resolveStorefrontPrice({ fallbackPrice: 12.85 })).toEqual({
      price: 12.85,
      source: "fallback",
    });
    expect(resolveStorefrontPrice({ pricingRule: { kind: "manual" } })).toEqual(
      { price: 0, source: "fallback" },
    );
  });

  test("match_ths_retail returns THS retail price or blocks when missing", () => {
    expect(
      resolveStorefrontPrice({
        pricingRule: { kind: "match_ths_retail" },
        thsRetailPrice: 29.5,
      }),
    ).toEqual({ price: 29.5, source: "rule" });

    expect(
      resolveStorefrontPrice({
        pricingRule: { kind: "match_ths_retail" },
        thsRetailPrice: 0,
      }),
    ).toEqual({ price: 0, source: "rule", blockedReason: "missing_ths_retail" });

    expect(
      resolveStorefrontPrice({
        pricingRule: { kind: "match_ths_retail" },
        thsRetailPrice: null,
      }),
    ).toEqual({ price: 0, source: "rule", blockedReason: "missing_ths_retail" });
  });

  test("cost_markup computes markup, non-decreasing .XX rounding, and margin floor", () => {
    expect(
      resolveStorefrontPrice({
        pricingRule: { kind: "cost_markup", markupPercent: 30 },
        cost: null,
      }),
    ).toEqual({ price: 0, source: "rule", blockedReason: "missing_cost" });

    expect(
      resolveStorefrontPrice({
        pricingRule: { kind: "cost_markup", markupPercent: 30 },
        cost: 10,
      }),
    ).toEqual({ price: 13, source: "rule" });

    // 10 * 1.30 = 13.00 -> rounds up to 13.99
    expect(
      resolveStorefrontPrice({
        pricingRule: {
          kind: "cost_markup",
          markupPercent: 30,
          roundToCents: 99,
        },
        cost: 10,
      }),
    ).toEqual({ price: 13.99, source: "rule" });

    // 10 * 1.299 = 12.99 -> stays 12.99
    expect(
      resolveStorefrontPrice({
        pricingRule: {
          kind: "cost_markup",
          markupPercent: 29.9,
          roundToCents: 99,
        },
        cost: 10,
      }),
    ).toEqual({ price: 12.99, source: "rule" });

    // 10 * 1.296 = 12.96 with roundToCents: 95 -> must NOT drop to 12.95, bumps to 13.95
    expect(
      resolveStorefrontPrice({
        pricingRule: {
          kind: "cost_markup",
          markupPercent: 29.6,
          roundToCents: 95,
        },
        cost: 10,
      }),
    ).toEqual({ price: 13.95, source: "rule" });

    // Markup 10% gives 11, but minMarginPercent 25% requires cost / 0.75 = 13.333... -> 13.34
    expect(
      resolveStorefrontPrice({
        pricingRule: {
          kind: "cost_markup",
          markupPercent: 10,
          minMarginPercent: 25,
        },
        cost: 10,
      }),
    ).toEqual({ price: 13.34, source: "rule" });

    // Floor + .99 rounding keeps both floor and .99 ending
    expect(
      resolveStorefrontPrice({
        pricingRule: {
          kind: "cost_markup",
          markupPercent: 10,
          roundToCents: 99,
          minMarginPercent: 25,
        },
        cost: 10,
      }),
    ).toEqual({ price: 13.99, source: "rule" });
  });

  test("retail_discount applies discount, rounding, and clamps up to margin floor when cost is present", () => {
    expect(
      resolveStorefrontPrice({
        pricingRule: { kind: "retail_discount", discountPercent: 15 },
        thsRetailPrice: null,
      }),
    ).toEqual({ price: 0, source: "rule", blockedReason: "missing_ths_retail" });

    expect(
      resolveStorefrontPrice({
        pricingRule: { kind: "retail_discount", discountPercent: 15 },
        thsRetailPrice: 20,
      }),
    ).toEqual({ price: 17, source: "rule" });

    expect(
      resolveStorefrontPrice({
        pricingRule: {
          kind: "retail_discount",
          discountPercent: 15,
          roundToCents: 99,
        },
        thsRetailPrice: 20,
      }),
    ).toEqual({ price: 17.99, source: "rule" });

    // 50% off $20 = $10, but cost=$10 with 20% min margin -> floor = 10 / 0.8 = 12.50
    expect(
      resolveStorefrontPrice({
        pricingRule: {
          kind: "retail_discount",
          discountPercent: 50,
          minMarginPercent: 20,
        },
        thsRetailPrice: 20,
        cost: 10,
      }),
    ).toEqual({ price: 12.5, source: "rule" });

    // Without cost, margin floor cannot clamp
    expect(
      resolveStorefrontPrice({
        pricingRule: {
          kind: "retail_discount",
          discountPercent: 50,
          minMarginPercent: 20,
        },
        thsRetailPrice: 20,
        cost: null,
      }),
    ).toEqual({ price: 10, source: "rule" });

    // 100% discount without cost stays 0 even with roundToCents
    expect(
      resolveStorefrontPrice({
        pricingRule: {
          kind: "retail_discount",
          discountPercent: 100,
          roundToCents: 99,
        },
        thsRetailPrice: 20,
      }),
    ).toEqual({ price: 0, source: "rule" });
  });
});

describe("rule helpers", () => {
  test("normalizeCatalogRule deduplicates, trims, lowercases, and sorts slugs", () => {
    expect(
      normalizeCatalogRule({
        kind: "filtered",
        brandSlugs: [" BD ", "hospira", "bd", ""],
        categorySlugs: ["Wound-Care", "pharmacy", "wound-care"],
      }),
    ).toEqual({
      kind: "filtered",
      brandSlugs: ["bd", "hospira"],
      categorySlugs: ["pharmacy", "wound-care"],
    });
  });

  test("validatePricingRule rejects out-of-range inputs and strips zero margin", () => {
    expect(
      validatePricingRule({ kind: "cost_markup", markupPercent: -5 }).ok,
    ).toBe(false);
    expect(
      validatePricingRule({ kind: "retail_discount", discountPercent: 120 }).ok,
    ).toBe(false);
    expect(
      validatePricingRule({
        kind: "cost_markup",
        markupPercent: 20,
        roundToCents: 100,
      }).ok,
    ).toBe(false);
    expect(
      validatePricingRule({
        kind: "cost_markup",
        markupPercent: 20,
        minMarginPercent: 100,
      }).ok,
    ).toBe(false);
    expect(
      validatePricingRule({
        kind: "cost_markup",
        markupPercent: 20,
        minMarginPercent: 0,
      }),
    ).toEqual({
      ok: true,
      rule: { kind: "cost_markup", markupPercent: 20 },
    });
  });

  test("marginPercentOf computes gross margin percentage", () => {
    expect(marginPercentOf(20, 15)).toBe(25);
    expect(marginPercentOf(20, null)).toBeNull();
    expect(marginPercentOf(0, 10)).toBeNull();
  });
});
