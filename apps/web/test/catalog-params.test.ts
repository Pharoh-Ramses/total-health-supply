import { describe, expect, it } from "vitest";

import { pageRange } from "@/components/catalog/catalog-pagination";
import { filterChoices } from "@/components/product-detail/variant-picker";
import { clampQuantity, parseQuantity } from "@/components/ui/quantity-input";
import {
  buildCatalogUrl,
  humanizeSlug,
  isBrowsableFacetSlug,
  parseCatalogParams,
} from "@/lib/catalog-params";
import { packagingFromDescription, verifiedSellingUnit } from "@/lib/catalog/packaging";
import { formatListPrice, meaningfulAttributeName } from "@/lib/catalog/product-variants";

describe("catalog urls", () => {
  it("keeps the page number beside a price cursor so the range label stays true", () => {
    const params = parseCatalogParams({ sort: "price-asc" });
    expect(buildCatalogUrl(params, { page: 3, cursor: "p~a~12.5~1" })).toBe(
      "/products?sort=price-asc&page=3&cursor=p%7Ea%7E12.5%7E1",
    );
    expect(buildCatalogUrl(params, { page: 1, cursor: null })).toBe("/products?sort=price-asc");
  });

  it("hides placeholder departments from browsing", () => {
    expect(isBrowsableFacetSlug("uncategorized")).toBe(false);
    expect(isBrowsableFacetSlug("medspa-filter-group")).toBe(false);
    expect(isBrowsableFacetSlug("wound-care")).toBe(true);
    expect(humanizeSlug("transparent-film-dressings")).toBe("Transparent Film Dressings");
  });
});

describe("pagination window", () => {
  it("never shows a page outside the catalog and fills single gaps", () => {
    expect(pageRange(1, 261)).toEqual([1, 2, 3, 4, "ellipsis", 261]);
    expect(pageRange(130, 261)).toEqual([1, "ellipsis", 129, 130, 131, "ellipsis", 261]);
    expect(pageRange(261, 261)).toEqual([1, "ellipsis", 258, 259, 260, 261]);
    expect(pageRange(4, 261)).toEqual([1, 2, 3, 4, 5, "ellipsis", 261]);
    expect(pageRange(5, 7)).toEqual([1, 2, 3, 4, 5, 6, 7]);
  });
});

describe("variant presentation", () => {
  it("shows one price when every variant costs the same", () => {
    const base = {
      _id: "p",
      title: "Splint",
      slug: "splint",
      sku: null,
      price: 32.46,
      regularPrice: null,
      onSale: false,
      stockStatus: "instock" as const,
      productType: "variable",
      variationCount: 4,
      imageUrl: null,
      imageAlt: null,
    };
    expect(formatListPrice({ ...base, minVariationPrice: 32.46, maxVariationPrice: 32.46 })).toBe(
      "$32.46",
    );
    expect(formatListPrice({ ...base, minVariationPrice: 9.12, maxVariationPrice: 215.74 })).toBe(
      "$9.12\u00a0– $215.74",
    );
  });

  it("drops generic attribute names", () => {
    expect(meaningfulAttributeName("Option")).toBeNull();
    expect(meaningfulAttributeName(" options ")).toBeNull();
    expect(meaningfulAttributeName("Size")).toBe("Size");
  });
});

describe("quantity", () => {
  it("clamps to whole numbers between 1 and 999", () => {
    expect(clampQuantity(0)).toBe(1);
    expect(clampQuantity(1.9)).toBe(1);
    expect(clampQuantity(5000)).toBe(999);
    expect(clampQuantity(Number.NaN)).toBe(1);
  });

  it("refuses decimals, zero and values over 999 instead of reinterpreting them", () => {
    expect(parseQuantity("15")).toBe(15);
    expect(parseQuantity("1.5")).toBeNull();
    expect(parseQuantity("0")).toBeNull();
    expect(parseQuantity("1000")).toBeNull();
    expect(parseQuantity("")).toBeNull();
  });
});

describe("option search", () => {
  const choice = (sku: string, label: string) =>
    ({
      key: sku,
      label,
      shortLabel: label,
      variation: { sku } as never,
    }) as unknown as Parameters<typeof filterChoices>[0][number];
  const choices = [
    choice("P1008-2-5", "Refill, Size 2, 5/pk (P1008-8 kit)"),
    choice("P1008-001", "Combo Pack"),
    choice("P1008-8", "Size 8"),
    choice("P1008-80", "Size 80"),
  ];

  it("narrows to the exact SKU when the query is a full SKU", () => {
    expect(filterChoices(choices, "p1008-8").map((item) => item.key)).toEqual(["P1008-8"]);
    expect(filterChoices(choices, " P1008-8 ".trim().toLowerCase()).map((item) => item.key)).toEqual([
      "P1008-8",
    ]);
  });

  it("falls back to partial matches otherwise", () => {
    expect(filterChoices(choices, "p1008-0").map((item) => item.key)).toEqual(["P1008-001"]);
    expect(filterChoices(choices, "").length).toBe(4);
  });
});

describe("selling unit", () => {
  const shared = "Single Bottle / 16 Bottles per Case";

  it("reads the unit from the SKU's own suffix, so case and each listings differ", () => {
    expect(verifiedSellingUnit({ sku: "BBR R5200-01-CS", packaging: shared, description: null })).toBe(
      "Case of 16 bottles",
    );
    expect(verifiedSellingUnit({ sku: "BBR R5200-01-EA", packaging: shared, description: null })).toBe(
      "Single bottle",
    );
    expect(verifiedSellingUnit({ sku: "GLV-300-BX", packaging: "100 Gloves per Box", description: null })).toBe(
      "Box of 100 gloves",
    );
  });

  it("reads whole, thousands-grouped pack counts and drops ambiguous ones", () => {
    const box = (packaging: string) =>
      verifiedSellingUnit({ sku: "GLV-300-BX", packaging, description: null });
    expect(box("1,200 Gloves per Box")).toBe("Box of 1,200 gloves");
    expect(box("1,000 Gloves per Box")).toBe("Box of 1,000 gloves");
    expect(box("Box of 1,000")).toBe("Box of 1,000");
    expect(box("1,20 Gloves per Box")).toBe("Box");
    expect(box("1.5 Gloves per Box")).toBe("Box");
    expect(box("0 Gloves per Box")).toBe("Box");
  });

  it("ignores SKU endings that are part of a maker's part number", () => {
    expect(
      verifiedSellingUnit({
        sku: "MDX 42638-TB",
        packaging: null,
        description: null,
        title: 'Safety Needle, 26G x 3/8" Fixed Hypodermic, 1mL TB Syringe, 100/bx',
        slug: "safety-needle-26g-tb-syringe",
      }),
    ).toBeNull();
    expect(
      verifiedSellingUnit({
        sku: "204602-BG",
        packaging: null,
        description: null,
        title: "OMNIMED BEAM® CLIPBOARDS",
        slug: "omnimed-beam-clipboards",
      }),
    ).toBeNull();
    expect(
      verifiedSellingUnit({ sku: "BV-IDS-CS", packaging: null, description: null, title: "BOVIE MOBILE STAND" }),
    ).toBeNull();
    expect(
      verifiedSellingUnit({ sku: "X-CS", packaging: null, description: null, slug: "gauze-case-of-12" }),
    ).toBe("Case");
  });

  it("never lets a SKU confirm its own ending, but accepts a sibling with a different unit", () => {
    const syringe = {
      sku: "MHC 830565-CS",
      packaging: null,
      description: null,
      title: "Standard Insulin Syringe Thin Wall",
      optionLabel: "MHC 830565-CS",
    };
    expect(verifiedSellingUnit(syringe)).toBeNull();
    expect(
      verifiedSellingUnit({ sku: "BV-IDS-CS", packaging: null, description: null, optionLabel: "BV-IDS-CS" }),
    ).toBeNull();
    expect(verifiedSellingUnit({ ...syringe, siblingSuffixes: ["BX"] })).toBe("Case");
    expect(verifiedSellingUnit({ ...syringe, siblingSuffixes: ["CS"] })).toBeNull();
  });

  it("ignores an inner count that follows 'of'", () => {
    expect(
      verifiedSellingUnit({ sku: "X-CS", packaging: "4 Boxes of 50 Gloves per Case", description: null }),
    ).toBe("Case");
    expect(
      verifiedSellingUnit({ sku: "X-CS", packaging: "6 Bottles of 16 oz per Case", description: null }),
    ).toBe("Case");
  });

  it("reads counts written without a noun, and only calls a single item what is counted", () => {
    const shared = "100 per Box / 800 per Case";
    expect(verifiedSellingUnit({ sku: "BD 309626-BX", packaging: shared, description: null })).toBe("Box of 100");
    expect(verifiedSellingUnit({ sku: "BD 309626-CS", packaging: shared, description: null })).toBe("Case of 800");
    expect(verifiedSellingUnit({ sku: "X-CS", packaging: "50/Case", description: null })).toBe("Case of 50");
    expect(verifiedSellingUnit({ sku: "X-EA", packaging: "Single Use, Sterile", description: null })).toBe("Each");
  });

  it("reads counts from a Packaging Configuration table row", () => {
    const packaging = packagingFromDescription(
      "<table><tr><td>Packaging Configuration</td><td>100 Dressings per Box / 4 Boxes per Case (400 Total)</td></tr></table>",
    );
    expect(packaging).toBe("100 Dressings per Box / 4 Boxes per Case (400 Total)");
    expect(verifiedSellingUnit({ sku: "MMM 1624W-CS", packaging, description: null })).toBe(
      "Case of 4 boxes",
    );
    expect(verifiedSellingUnit({ sku: "MMM 1624W-BX", packaging, description: null })).toBe(
      "Box of 100 dressings",
    );
  });

  it("falls back to an explicit unit code line and never guesses from loose packaging text", () => {
    expect(
      verifiedSellingUnit({ sku: "BEC 1727170106", packaging: null, description: "<p>BEC 1727170106</p><p>EA/1</p>" }),
    ).toBe("Each");
    expect(
      verifiedSellingUnit({ sku: "PFI 00409488810", packaging: "25 Vials per Tray/Box", description: null }),
    ).toBeNull();
  });
});
