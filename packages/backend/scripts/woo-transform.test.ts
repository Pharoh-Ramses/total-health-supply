import assert from "node:assert/strict";

import { transformWooCatalog } from "./woo-transform";

const result = transformWooCatalog({
  brands: [{ wooCommerceId: 1, title: "Wondfo USA", slug: "wondfo-usa" }],
  categories: [
    {
      wooCommerceId: 665,
      title: "Diagnostics",
      slug: "diagnostics",
      parentWooCommerceId: null,
      description: "",
    },
    {
      wooCommerceId: 870,
      title: "(Prescription) Immune Globulin",
      slug: "prescription-immune-globulin",
      parentWooCommerceId: 665,
    },
  ],
  products: [
    {
      wooCommerceId: 10,
      title: "Hidden item",
      slug: "hidden",
      sku: "HID-1",
      status: "publish",
      catalogVisibility: "hidden",
      price: 1,
    },
    {
      wooCommerceId: 11,
      title: "No price item",
      slug: "no-price",
      sku: "NOPRICE",
      status: "publish",
      catalogVisibility: "visible",
    },
    {
      wooCommerceId: 20,
      title: "Alcohol test",
      slug: "alcohol-test",
      sku: "WON WETG-300",
      productType: "variable",
      status: "publish",
      catalogVisibility: "visible",
      price: 15,
      brands: [{ wooCommerceId: 1, title: "Wondfo USA", slug: "wondfo-usa" }],
      categories: [{ wooCommerceId: 665, title: "Diagnostics", slug: "diagnostics" }],
      images: [{ sourceUrl: "https://totalhealth.supply/wp-content/uploads/x.jpg" }],
      variations: [
        {
          wooCommerceId: 21,
          sku: "WON WETG-300",
          name: "Box (25/EA)",
          price: 23.31,
        },
      ],
    },
    {
      wooCommerceId: 30,
      title: "Bacteriostatic Water",
      slug: "bac-water",
      sku: "BAC",
      productType: "variable",
      status: "publish",
      catalogVisibility: "visible",
      price: 3.99,
      categories: [
        {
          wooCommerceId: 870,
          title: "(Prescription) Immune Globulin",
          slug: "prescription-immune-globulin",
        },
      ],
      variations: [
        {
          wooCommerceId: 31,
          sku: "BAC-30ML",
          name: "30mL Vial",
          attributes: [{ name: "Size", option: "30mL Vial" }],
          price: 8.55,
        },
        { wooCommerceId: 32, sku: "BAC-10ML", name: "10mL Vial", price: 5.85 },
      ],
    },
    {
      wooCommerceId: 40,
      title: "Same title copy A",
      slug: "same-a",
      sku: "SAME-1",
      status: "publish",
      catalogVisibility: "visible",
      price: 4,
      descriptionHtml: "<p>short</p>",
    },
    {
      wooCommerceId: 41,
      title: "Same title copy A - Copy",
      slug: "same-b",
      sku: "SAME-1",
      status: "publish",
      catalogVisibility: "visible",
      price: 4,
      descriptionHtml: "<p>longer description for canonical pick</p>",
      images: [{ sourceUrl: "https://totalhealth.supply/wp-content/uploads/y.jpg" }],
    },
    {
      wooCommerceId: 50,
      title: "Stethoscope",
      slug: "steth",
      sku: "540",
      status: "publish",
      catalogVisibility: "visible",
      price: 10.52,
    },
    {
      wooCommerceId: 51,
      title: "Neckband",
      slug: "neckband",
      sku: "540",
      status: "publish",
      catalogVisibility: "visible",
      price: 3.86,
    },
  ],
});

assert.equal(result.brands.find(row => row.slug === "wondfo-usa")?.productCount, 0);
assert.equal(result.stats.skippedHiddenOrDraft, 1);
assert.equal(result.stats.skippedNoPrice, 1);
assert.equal(result.skus.some((row) => row.sku === "WON WETG-300" && row.wooRetailPrice === 23.31), true);
assert.equal(result.skus.some((row) => row.sku === "BAC-30ML"), true);
assert.equal(result.skus.some((row) => row.sku === "BAC-10ML"), true);
assert.equal(result.skus.find((row) => row.sku === "BAC-30ML")?.wooParentId, 30);
assert.equal(result.skus.find((row) => row.sku === "BAC-30ML")?.variantLabel, "30mL Vial");
assert.equal(result.skus.find((row) => row.sku === "BAC-10ML")?.wooParentId, 30);
assert.equal(result.skus.find((row) => row.sku === "BAC-10ML")?.variantLabel, "10mL Vial");
assert.equal(result.skus.find((row) => row.sku === "WON WETG-300")?.wooParentId, undefined);
assert.equal(
  result.skus.find((row) => row.sku === "BAC-30ML")?.distributionClass,
  "provider_only",
);
assert.equal(result.skus.filter((row) => row.sku === "SAME-1").length, 1);
assert.equal(result.skus.some((row) => row.sku === "540__50"), true);
assert.equal(result.skus.some((row) => row.sku === "540__51"), true);
assert.equal(result.categories.find((row) => row.slug === "diagnostics")?.isRoot, true);
assert.equal(
  result.categories.find((row) => row.slug === "prescription-immune-globulin")?.isRoot,
  false,
);

console.log("woo-transform: all checks passed");
