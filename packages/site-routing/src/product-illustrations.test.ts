import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";

import {
  productIllustrationPath,
  resolveProductImage,
} from "@ths/site-routing/product-illustrations";

const files = new Set<string>();
const inventory = readFileSync(
  new URL(
    "../../../docs/customer-launch-audit/retest/illustrations.tsv",
    import.meta.url,
  ),
  "utf8",
);
for (const row of inventory.trim().split("\n").slice(1)) {
  const [sku, , before, file] = row.split("\t");
  if (before !== "Photo") assert.ok(file, sku);
  const path = file ? "/shop-static/product-illustrations/" + file : null;
  assert.equal(productIllustrationPath(sku), path, sku);
  if (file) files.add(file);
}
const publicDir = new URL(
  "../../../apps/web/public/shop-static/product-illustrations/",
  import.meta.url,
);
assert.deepEqual(new Set(readdirSync(publicDir)), files);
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
