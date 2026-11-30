import { describe, expect, test } from "vitest";

import {
  getDistinctOptionLabels,
  isListedCategory,
  meaningfulDescriptionHtml,
  pickDefaultVariation,
  resolveProductDetails,
} from "@/lib/catalog/product-variants";
import type { ProductVariation } from "@/lib/catalog/types";

function variation(overrides: Partial<ProductVariation>): ProductVariation {
  return {
    wooCommerceId: 1,
    skuId: null,
    slug: null,
    sku: null,
    name: null,
    descriptionHtml: null,
    packaging: null,
    attributes: [],
    price: 10,
    regularPrice: 10,
    salePrice: null,
    onSale: false,
    stockStatus: "instock",
    manageStock: false,
    stockQuantity: null,
    imageUrl: null,
    imageAlt: null,
    ...overrides,
  };
}

describe("meaningfulDescriptionHtml", () => {
  test("returns null when every block repeats the SKU, title or option label", () => {
    expect(
      meaningfulDescriptionHtml(
        "<p>P2012-L34</p>\n<p>Carpal Lift NP, Left, Medium/ Large (083872)</p>",
        {
          sku: "P2012-L34",
          title: "3 POINT PRODUCTS CARPAL LIFT™ NP",
          optionLabel: "Carpal Lift NP, Left, Medium/ Large (083872) (EA)",
        },
      ),
    ).toBeNull();
  });

  test("matches case-insensitively and ignores trailing punctuation", () => {
    expect(
      meaningfulDescriptionHtml("<p>  gauze   SPONGE 4x4. </p><p>bx/100</p>", {
        title: "Gauze Sponge 4x4",
        packaging: "BX/100",
      }),
    ).toBeNull();
  });

  test("drops lines that only rearrange the option label", () => {
    expect(
      meaningfulDescriptionHtml(
        "<p>P1008-2-5</p>\n<p>Oval-8 Finger Splint Refill, Size 2, 5/pk (090729)</p>",
        {
          sku: "P1008-2-5",
          title: "3 POINT PRODUCTS OVAL-8® FINGER SPLINTS",
          optionLabel: "Finger Splint Refill, Size 2, 5/pk (090729)",
        },
      ),
    ).toBeNull();
  });

  test("keeps meaningful blocks and removes empty lists", () => {
    const html = meaningfulDescriptionHtml(
      "<p>BEC 1727170106</p>\n<p>Sodium Chloride Injection Solution 0.9 %</p>\n<ul>\n<li>EA/1</li>\n<li>500 mL Bag</li>\n</ul>",
      {
        sku: "BEC 1727170106",
        title: "0.9 % Sodium Chloride Injection, USP, 500 mL Bag",
      },
    );
    expect(html).toContain("Sodium Chloride Injection Solution 0.9 %");
    expect(html).toContain("<li>EA/1</li>");
    expect(html).not.toContain("BEC 1727170106");
    expect(html).not.toContain("500 mL Bag");
  });

  test("splits plain text and <br> lines", () => {
    expect(
      meaningfulDescriptionHtml("ABC-1<br>Latex free, sterile", {
        sku: "abc-1",
      }),
    ).toBe("<p>Latex free, sterile</p>");
    expect(
      meaningfulDescriptionHtml("<p>ABC-1<br/>Latex free</p>", { sku: "ABC-1" }),
    ).toBe("<p>Latex free</p>");
  });

  test("never strips table cells", () => {
    const table =
      "<table><tbody><tr><td><p>Volume</p></td><td><p>10 mL</p></td></tr></tbody></table>";
    expect(
      meaningfulDescriptionHtml(`<p>PFI 1</p>${table}`, {
        sku: "PFI 1",
        title: "Saline 10 mL Volume",
      }),
    ).toBe(table);
  });

  test("returns null for empty or whitespace-only input", () => {
    expect(meaningfulDescriptionHtml(null, {})).toBeNull();
    expect(meaningfulDescriptionHtml("<p>&nbsp;</p>", {})).toBeNull();
  });
});

describe("getDistinctOptionLabels", () => {
  test("strips the shared leading and trailing words", () => {
    expect(
      getDistinctOptionLabels([
        "Carpal Lift NP, Left, Medium/ Large (083872) (EA)",
        "Carpal Lift NP, Left, Small/ Medium (083871) (EA)",
        "Carpal Lift NP, Right, Medium/ Large (083870) (EA)",
      ]),
    ).toEqual([
      "Left, Medium/ Large (083872)",
      "Left, Small/ Medium (083871)",
      "Right, Medium/ Large (083870)",
    ]);
  });

  test("keeps full labels when nothing is shared or only one label exists", () => {
    expect(getDistinctOptionLabels(["Kit", "Sizing Set"])).toEqual([
      "Kit",
      "Sizing Set",
    ]);
    expect(getDistinctOptionLabels(["Only option (EA)"])).toEqual([
      "Only option (EA)",
    ]);
    expect(getDistinctOptionLabels([])).toEqual([]);
  });

  test("falls back to the full label when the remainder would be empty", () => {
    expect(getDistinctOptionLabels(["Small (EA)", "Small (EA)"])).toEqual([
      "Small (EA)",
      "Small (EA)",
    ]);
  });

  test("leaves at least one word in the shortest label", () => {
    expect(getDistinctOptionLabels(["Size 2", "Size 2 Large"])).toEqual([
      "2",
      "2 Large",
    ]);
  });
});

describe("pickDefaultVariation", () => {
  const variations = [
    variation({ wooCommerceId: 1, sku: "A", skuId: "sku_a" }),
    variation({ wooCommerceId: 2, sku: "B", skuId: "sku_b" }),
    variation({ wooCommerceId: 3, sku: "C", skuId: "sku_c" }),
  ];

  test("prefers the selected SKU id, then the product SKU, then the first", () => {
    expect(
      pickDefaultVariation(variations, { selectedSkuId: "sku_c", sku: "B" })?.sku,
    ).toBe("C");
    expect(pickDefaultVariation(variations, { sku: "B" })?.sku).toBe("B");
    expect(
      pickDefaultVariation(variations, { selectedSkuId: "missing", sku: "Z" })
        ?.sku,
    ).toBe("A");
    expect(pickDefaultVariation([], {})).toBeNull();
  });
});

describe("isListedCategory", () => {
  test("hides placeholder and merchandising filter groups", () => {
    expect(isListedCategory({ slug: "uncategorized" })).toBe(false);
    expect(isListedCategory({ slug: "medspa-filter-group" })).toBe(false);
    expect(isListedCategory({ slug: "iv-solutions" })).toBe(true);
  });
});

describe("resolveProductDetails", () => {
  const left = variation({
    wooCommerceId: 1,
    sku: "L23",
    name: "Splint, Left (EA)",
    descriptionHtml: "<p>L23</p><p>Splint, Left</p><p>Fits wrists 5–7 in.</p>",
  });
  const right = variation({
    wooCommerceId: 2,
    sku: "R34",
    name: "Splint, Right (EA)",
    descriptionHtml: "<p>R34</p><p>Splint, Right</p><p>Fits wrists 7–9 in.</p>",
  });

  test("uses the selected variation when the product copy is a reused variant description", () => {
    const details = resolveProductDetails(
      {
        title: "Splint",
        sku: "L23",
        descriptionHtml: " <p>L23</p><p>Splint, Left</p>\n<p>Fits wrists 5–7 in.</p>",
        variations: [left, right],
      },
      right,
    );
    expect(details.sharedHtml).toBe("<p>Fits wrists 7–9 in.</p>");
    expect(details.variantHtml).toBeNull();
  });

  test("shows shared copy followed by the selected variant's own copy", () => {
    const details = resolveProductDetails(
      {
        title: "Splint",
        sku: "L23",
        descriptionHtml: "<p>Breathable neoprene wrist support.</p>",
        variations: [left, right],
      },
      right,
    );
    expect(details.sharedHtml).toBe("<p>Breathable neoprene wrist support.</p>");
    expect(details.variantHtml).toBe("<p>Fits wrists 7–9 in.</p>");
  });

  test("hides everything when only identifiers remain", () => {
    expect(
      resolveProductDetails(
        {
          title: "Saline 500 mL Bag",
          sku: "BEC 1",
          descriptionHtml: "<p>BEC 1</p><p>500 mL Bag</p>",
          variations: [],
        },
        null,
      ),
    ).toEqual({ sharedHtml: null, variantHtml: null });
  });
});
