import { expect, test } from "vitest";

import { parseSavedProducts, toggleSavedProduct, type BrowserSavedProduct } from "../lib/saved-products/browser-store";

const gauze: BrowserSavedProduct = {
  skuId: "sku_gauze",
  slug: "gauze-pads",
  title: "Gauze pads",
  sku: "GZ-100",
  imageUrl: null,
  savedAt: 1_700_000_000_000,
};

test("a stored list reads back as saved products", () => {
  expect(parseSavedProducts(JSON.stringify([gauze]))).toEqual([gauze]);
});

test("nothing stored, broken JSON, a non-list, or any malformed entry reads as nothing saved", () => {
  expect(parseSavedProducts(null)).toEqual([]);
  expect(parseSavedProducts("{not json")).toEqual([]);
  expect(parseSavedProducts(JSON.stringify({ skuId: "sku_gauze" }))).toEqual([]);
  expect(parseSavedProducts(JSON.stringify([gauze, { ...gauze, skuId: 7 }]))).toEqual([]);
  expect(parseSavedProducts(JSON.stringify([{ ...gauze, savedAt: "yesterday" }]))).toEqual([]);
  expect(parseSavedProducts(JSON.stringify([{ ...gauze, skuId: "" }]))).toEqual([]);
});

test("saving adds the product first, and saving it again removes it", () => {
  const syringe = { _id: "sku_syringe", slug: "syringe", title: "Syringe", sku: null, imageUrl: "https://x/s.png" };
  const saved = toggleSavedProduct([gauze], syringe, 42);
  expect(saved).toEqual([
    { skuId: "sku_syringe", slug: "syringe", title: "Syringe", sku: null, imageUrl: "https://x/s.png", savedAt: 42 },
    gauze,
  ]);
  expect(toggleSavedProduct(saved, syringe, 43)).toEqual([gauze]);
});
