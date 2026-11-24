import { describe, expect, test } from "vitest";

import {
  decodeHtmlEntities,
  productGroupSpec,
  stripTrailingUom,
} from "./productGrouping";

describe("decodeHtmlEntities", () => {
  test("decodes named, decimal, and hex HTML entities without double-decoding", () => {
    expect(
      decodeHtmlEntities(
        "Wondfo&reg; 2&quot; &times; 2&quot; &ndash; Box&#160;&amp; Case &#x2014; 1/2&#39;",
      ),
    ).toBe("Wondfo® 2\" × 2\" – Box & Case — 1/2'");
    expect(decodeHtmlEntities("&amp;lt;safe&amp;gt;")).toBe("&lt;safe&gt;");
  });
});

describe("stripTrailingUom", () => {
  test("strips trailing parenthetical units with or without leading space", () => {
    expect(
      stripTrailingUom(
        "BSN MEDICAL JOBST® ULTRASHEER COMPRESSION STOCKINGS(pr)",
      ),
    ).toEqual({
      baseTitle: "BSN MEDICAL JOBST® ULTRASHEER COMPRESSION STOCKINGS",
      uom: "PR",
    });
    expect(
      stripTrailingUom("AED Pediatric Training Pads Powerheart  (BX) "),
    ).toEqual({
      baseTitle: "AED Pediatric Training Pads Powerheart",
      uom: "BX",
    });
    expect(stripTrailingUom("Gauze Sponges 4x4 (Case)")).toEqual({
      baseTitle: "Gauze Sponges 4x4",
      uom: "CASE",
    });
  });

  test("preserves non-UOM trailing parentheticals", () => {
    expect(
      stripTrailingUom(
        "Bacteriostatic Water for Injection, USP, Multiple-Dose Vial (MDV)",
      ),
    ).toEqual({
      baseTitle:
        "Bacteriostatic Water for Injection, USP, Multiple-Dose Vial (MDV)",
      uom: null,
    });
  });
});

describe("productGroupSpec", () => {
  test("collapses simple products sharing base title across different UOMs into one groupKey", () => {
    const box = productGroupSpec({
      sku: "SYR-BX",
      title: "Tuberculin Syringe 1mL (BX)",
      brand: "BD",
      description: "<p>SYR-BX</p><p>1mL Slip Tip Syringe, 27G x 1/2 in</p>",
    });
    const cs = productGroupSpec({
      sku: "SYR-CS",
      title: "Tuberculin Syringe 1mL(CS)",
      brand: "BD",
      description: "<p>SYR-CS</p><p>1mL Slip Tip Syringe, 27G x 1/2 in</p>",
    });

    expect(box.groupKey).toBe(cs.groupKey);
    expect(box.groupKey).toBe("title:tuberculin syringe 1ml::bd");
    expect(box.baseTitle).toBe("Tuberculin Syringe 1mL");
    expect(box.variantLabel).toBe("1mL Slip Tip Syringe, 27G x 1/2 in (BX)");
    expect(cs.variantLabel).toBe("1mL Slip Tip Syringe, 27G x 1/2 in (CS)");
  });

  test("keeps different brands with the same title separate", () => {
    const medline = productGroupSpec({
      sku: "MED-1",
      title: "Nitrile Exam Gloves (BX)",
      brand: "Medline",
    });
    const mckesson = productGroupSpec({
      sku: "MCK-1",
      title: "Nitrile Exam Gloves (BX)",
      brand: "McKesson",
    });
    const unbranded = productGroupSpec({
      sku: "GEN-1",
      title: "Nitrile Exam Gloves (BX)",
    });

    expect(medline.groupKey).not.toBe(mckesson.groupKey);
    expect(medline.groupKey).not.toBe(unbranded.groupKey);
    expect(medline.groupKey).toBe("title:nitrile exam gloves::medline");
    expect(mckesson.groupKey).toBe("title:nitrile exam gloves::mckesson");
    expect(unbranded.groupKey).toBe("title:nitrile exam gloves::");
  });

  test("groups wooParentId variable products under woo:<id> and extracts en-dash variant label", () => {
    const thirty = productGroupSpec({
      sku: "BAC-30ML",
      title: "Bacteriostatic Water (EA) – 30mL Vial",
      brand: "Hospira",
      wooParentId: 102355,
    });
    const ten = productGroupSpec({
      sku: "BAC-10ML",
      title: "Bacteriostatic Water (EA) – 10mL Vial",
      brand: "Hospira",
      wooParentId: 102355,
    });

    expect(thirty.groupKey).toBe("woo:102355");
    expect(ten.groupKey).toBe("woo:102355");
    expect(thirty.baseTitle).toBe("Bacteriostatic Water");
    expect(thirty.variantLabel).toBe("30mL Vial");
    expect(ten.variantLabel).toBe("10mL Vial");
  });

  test("honors an explicit variantLabel when provided", () => {
    const spec = productGroupSpec({
      sku: "BAC-30ML",
      title: "Bacteriostatic Water – 30mL Vial",
      wooParentId: 102355,
      variantLabel: "30mL Multi-Dose",
    });
    expect(spec.variantLabel).toBe("30mL Multi-Dose");
  });

  test("strips code-prefix lines and leading item-code tokens cleanly", () => {
    const htmlLines = productGroupSpec({
      sku: "119704",
      title: "BSN MEDICAL JOBST® ULTRASHEER COMPRESSION STOCKINGS(pr)",
      brand: "BSN Medical",
      description:
        "<p>119704</p><p>Compression Stocking, Waist High, 30-40 mmHG, Closed Toe, Espresso, Small</p>",
    });
    expect(htmlLines.variantLabel).toBe(
      "Compression Stocking, Waist High, 30-40 mmHG, Closed Toe, Espresso, Small (PR)",
    );

    const inlineCode = productGroupSpec({
      sku: "BD-26044",
      title: "Tuberculin Syringe (BX)",
      description: "<p>26044 Tuberculin Syringe 1mL 25G 5/8 in 100/bx</p>",
    });
    expect(inlineCode.variantLabel).toBe(
      "Tuberculin Syringe 1mL 25G 5/8 in 100/bx",
    );

    const skuInlinePrefix = productGroupSpec({
      sku: "CHU 02260008552",
      title: "Simply Saline Wound Wash (EA)",
      description:
        "<p>CHU <span>02260008552</span></p><p>7.4oz Can Sterile Mist</p>",
    });
    expect(skuInlinePrefix.variantLabel).toBe("7.4oz Can Sterile Mist (EA)");
  });

  test("caps long variant labels at 100 chars while keeping UOM suffix", () => {
    const spec = productGroupSpec({
      sku: "LONG-1",
      title: "Long Product (CS)",
      description: `<p>${"Detailed description segment ".repeat(8)}</p>`,
    });
    expect(spec.variantLabel.length).toBeLessThanOrEqual(100);
    expect(spec.variantLabel.endsWith("(CS)")).toBe(true);
  });

  test("falls back safely to SKU for empty or code-only descriptions", () => {
    expect(
      productGroupSpec({
        sku: "SOLO-1",
        title: "Singleton Exam Lamp",
      }),
    ).toEqual({
      groupKey: "title:singleton exam lamp::",
      baseTitle: "Singleton Exam Lamp",
      variantLabel: "SOLO-1",
    });

    expect(
      productGroupSpec({
        sku: "CODE-ONLY",
        title: "Only Code Product (EA)",
        description: "<p>CODE-ONLY</p>",
      }).variantLabel,
    ).toBe("CODE-ONLY");
  });
});
