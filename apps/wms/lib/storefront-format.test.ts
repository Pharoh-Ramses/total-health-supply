import { describe, expect, it } from "vitest";

import {
  formatCatalogRuleSummary,
  formatOfferReason,
  formatPriceRange,
  formatPricingRuleModifiers,
  formatPricingRuleSummary,
  isBlockedOfferReason,
  isValidStorefrontSlug,
  parseNonNegativeInput,
  previewPricingRule,
  suggestStorefrontSlug,
} from "./storefront-format";

describe("suggestStorefrontSlug", () => {
  it("normalizes names into lowercase hyphenated slugs", () => {
    expect(suggestStorefrontSlug("Vitality Wellness Clinic")).toBe(
      "vitality-wellness-clinic",
    );
    expect(suggestStorefrontSlug("  Dr. Smith's — Rx & OTC!  ")).toBe(
      "dr-smith-s-rx-otc",
    );
    expect(suggestStorefrontSlug("Café Santé")).toBe("cafe-sante");
  });

  it("caps suggested slugs at 64 characters without a trailing hyphen", () => {
    const longName = `${"alpha-".repeat(12)}end`;
    const slug = suggestStorefrontSlug(longName);
    expect(slug.length).toBeLessThanOrEqual(64);
    expect(slug.endsWith("-")).toBe(false);
    expect(isValidStorefrontSlug(slug)).toBe(true);
  });

  it("validates slugs against the backend slug rule", () => {
    expect(isValidStorefrontSlug("a")).toBe(true);
    expect(isValidStorefrontSlug("acme-health-2")).toBe(true);
    expect(isValidStorefrontSlug("")).toBe(false);
    expect(isValidStorefrontSlug("-acme")).toBe(false);
    expect(isValidStorefrontSlug("acme-")).toBe(false);
    expect(isValidStorefrontSlug("acme_health")).toBe(false);
    expect(isValidStorefrontSlug("a".repeat(65))).toBe(false);
  });
});

describe("formatCatalogRuleSummary", () => {
  it("formats all, curated, and filtered catalog rules", () => {
    expect(formatCatalogRuleSummary({ kind: "all" })).toBe("All eligible");
    expect(formatCatalogRuleSummary({ kind: "curated" })).toBe("Curated");
    expect(
      formatCatalogRuleSummary({
        kind: "filtered",
        brandSlugs: ["thorne"],
        categorySlugs: ["vitamins", "minerals"],
      }),
    ).toBe("Filtered (1 brand, 2 categories)");
    expect(
      formatCatalogRuleSummary({
        kind: "filtered",
        brandSlugs: ["thorne", "metagenics"],
        categorySlugs: [],
      }),
    ).toBe("Filtered (2 brands)");
    expect(
      formatCatalogRuleSummary({
        kind: "filtered",
        brandSlugs: [],
        categorySlugs: ["probiotics"],
      }),
    ).toBe("Filtered (1 category)");
    expect(
      formatCatalogRuleSummary({
        kind: "filtered",
        brandSlugs: [],
        categorySlugs: [],
      }),
    ).toBe("Filtered (0 brands, 0 categories)");
  });
});

describe("formatPricingRuleSummary & modifiers", () => {
  it("formats each pricing rule summary cleanly", () => {
    expect(formatPricingRuleSummary({ kind: "manual" })).toBe("Manual");
    expect(formatPricingRuleSummary({ kind: "match_ths_retail" })).toBe(
      "Match THS retail",
    );
    expect(
      formatPricingRuleSummary({ kind: "cost_markup", markupPercent: 35 }),
    ).toBe("Cost + 35%");
    expect(
      formatPricingRuleSummary({ kind: "retail_discount", discountPercent: 12.5 }),
    ).toBe("THS retail − 12.5%");
  });

  it("formats rounding and minimum margin modifiers", () => {
    expect(
      formatPricingRuleModifiers({
        kind: "cost_markup",
        markupPercent: 35,
        roundToCents: 99,
        minMarginPercent: 30,
      }),
    ).toEqual(["End in .99", "Min 30% margin"]);
    expect(
      formatPricingRuleModifiers({
        kind: "retail_discount",
        discountPercent: 10,
        roundToCents: 5,
      }),
    ).toEqual(["End in .05"]);
    expect(formatPricingRuleModifiers({ kind: "match_ths_retail" })).toEqual([]);
  });
});

describe("previewPricingRule", () => {
  it("handles manual and match THS retail modes against default sample", () => {
    expect(previewPricingRule({ kind: "manual" })).toMatchObject({
      kind: "manual",
      price: null,
      marginPercent: null,
      floorApplied: false,
    });
    expect(previewPricingRule({ kind: "match_ths_retail" })).toMatchObject({
      kind: "computed",
      price: 20,
      marginPercent: 50,
      floorApplied: false,
    });
  });

  it("computes cost markup with rounding and minimum margin floor", () => {
    expect(
      previewPricingRule({
        kind: "cost_markup",
        markupPercent: 35,
        roundToCents: 99,
      }),
    ).toMatchObject({
      kind: "computed",
      price: 13.99,
      marginPercent: 28.5,
      floorApplied: false,
    });

    expect(
      previewPricingRule({
        kind: "cost_markup",
        markupPercent: 20,
        minMarginPercent: 40,
      }),
    ).toMatchObject({
      kind: "computed",
      price: 16.67,
      marginPercent: 40,
      floorApplied: true,
    });
  });

  it("computes retail discount with margin floor and cents rounding", () => {
    expect(
      previewPricingRule({
        kind: "retail_discount",
        discountPercent: 15,
        roundToCents: 99,
      }),
    ).toMatchObject({
      kind: "computed",
      price: 17.99,
      marginPercent: 44.4,
      floorApplied: false,
    });

    expect(
      previewPricingRule({
        kind: "retail_discount",
        discountPercent: 40,
        minMarginPercent: 30,
        roundToCents: 99,
      }),
    ).toMatchObject({
      kind: "computed",
      price: 14.99,
      marginPercent: 33.3,
      floorApplied: true,
    });
  });

  it("reports invalid pricing parameters without throwing", () => {
    expect(
      previewPricingRule({ kind: "cost_markup", markupPercent: -5 }).kind,
    ).toBe("invalid");
    expect(
      previewPricingRule({ kind: "retail_discount", discountPercent: 105 }).kind,
    ).toBe("invalid");
    expect(
      previewPricingRule({
        kind: "cost_markup",
        markupPercent: 25,
        roundToCents: 100,
      }).kind,
    ).toBe("invalid");
    expect(
      previewPricingRule({
        kind: "cost_markup",
        markupPercent: 25,
        minMarginPercent: 100,
      }).kind,
    ).toBe("invalid");
  });
});

describe("offer & price display helpers", () => {
  it("classifies blocked offer reasons and formats labels", () => {
    expect(isBlockedOfferReason("distribution_class")).toBe(true);
    expect(isBlockedOfferReason("paused")).toBe(true);
    expect(isBlockedOfferReason("inactive_sku")).toBe(true);
    expect(isBlockedOfferReason("rule_curated")).toBe(false);
    expect(formatOfferReason("distribution_class")).toBe(
      "Blocked: distribution eligibility",
    );
  });

  it("formats price ranges and parses numeric inputs", () => {
    expect(formatPriceRange(null, null)).toBe("—");
    expect(formatPriceRange(19.99, 19.99)).toBe("$19.99");
    expect(formatPriceRange(12, 24.5)).toBe("$12.00 – $24.50");
    expect(parseNonNegativeInput("  ")).toBeNull();
    expect(parseNonNegativeInput("0")).toBe(0);
    expect(parseNonNegativeInput("18.50")).toBe(18.5);
    expect(parseNonNegativeInput("-1")).toBe("invalid");
    expect(parseNonNegativeInput("abc")).toBe("invalid");
  });
});
