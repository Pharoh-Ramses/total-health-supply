import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

import {
  productIllustrationPath,
  resolveProductImage,
} from "@ths/site-routing/product-illustrations";

const audit = readFileSync(
  new URL(
    "../../../docs/customer-launch-audit/retest/photos.tsv",
    import.meta.url,
  ),
  "utf8",
);
const skus = audit
  .trim()
  .split("\n")
  .slice(1)
  .map((row) => row.split("\t")[0]);
const names = [
  "clear-bandage",
  "waterproof-bandage",
  "underpad",
  "blue-mask",
  "safety-syringe",
  "tourniquet",
  "laceration-tray",
  "lavender-mask",
  "swab-collection-kit",
  "red-biohazard-bags",
  "control-swabs",
  "adult-wipes",
  "safety-lancet",
  "specimen-zip-bag",
  "exam-paper",
  "luer-lock-syringe",
  "adhesive-bag",
  "lubricating-jelly",
  "sharps-container",
  "suture-removal",
  "specimen-cup",
  "disinfectant-refill",
  "hcg-strip",
  "large-transport-bag",
];
assert.deepEqual(
  skus.map(productIllustrationPath),
  names.map((name) => `/shop-static/product-illustrations/${name}.webp`),
);
for (const sku of [null, "", "4670", "004670-B", "EXE26050", "toString"]) {
  assert.equal(productIllustrationPath(sku), null);
}

const sku = "WOO-84688";
const src = "https://totalhealth.supply/wp-content/uploads/2019/04/hcg25.jpg";
const supplier = resolveProductImage({ sku, src });
assert.equal(supplier?.kind, "supplier");
assert.equal(supplier?.src, src);
const illustration = resolveProductImage({ sku, src: null });
assert.equal(illustration?.kind, "illustration");
assert.equal(
  illustration?.src,
  "/shop-static/product-illustrations/hcg-strip.webp",
);
assert.deepEqual(supplier?.fallback, illustration);
for (const broken of [
  " ",
  "missing.jpg",
  "https://",
  "//example.com/photo.jpg",
]) {
  assert.deepEqual(resolveProductImage({ sku, src: broken }), illustration);
}
assert.equal(illustration?.fallback, null);
assert.equal(resolveProductImage({ sku: "unknown", src })?.fallback, null);
assert.equal(resolveProductImage({ sku: "unknown", src: null }), null);
