import { readFileSync, writeFileSync } from "node:fs";
import { transformWooCatalog } from "./woo-transform";
import { legacyProductSlug } from "../../site-routing/src/legacy-product-slug";

const source = new URL("../../../apps/web/woocommerce-export.json", import.meta.url);
const target = new URL("../../site-routing/src/legacy-products.json", import.meta.url);
const catalog = JSON.parse(readFileSync(process.env.WOO_EXPORT_PATH || source, "utf8"));
const { skus } = transformWooCatalog(catalog);
const destinations = new Map<number, string>();
const unique = new Set<string>();
const ambiguous = new Set<string>();
for (const sku of skus) {
  if (unique.has(sku.slug)) ambiguous.add(sku.slug);
  unique.add(sku.slug);
  for (const id of sku.mergedWooCommerceIds) destinations.set(id, sku.slug);
}

const exceptions = new Map<string, string>();
let checked = 0;
let recovery = 0;
for (const item of catalog.products) {
  if (item.status !== "publish" || !item.legacyPermalink) continue;
  const path = new URL(item.legacyPermalink).pathname;
  if (!path.startsWith("/shop/")) continue;
  const old = path.split("/").filter(Boolean).at(-1)!.toLowerCase();
  const slug = destinations.get(item.wooCommerceId);
  checked++;
  if (slug && !ambiguous.has(slug)) {
    if (slug !== legacyProductSlug(old)) exceptions.set(old, "/products/" + slug);
  } else {
    const q = item.sku?.trim() || old.replaceAll("-", " ").slice(0, 80);
    exceptions.set(old, "/search?" + new URLSearchParams({ q }));
    recovery++;
  }
}

const content = JSON.stringify(Object.fromEntries([...exceptions].sort()), null, 2) + "\n";
if (process.argv.includes("--check")) {
  if (readFileSync(target, "utf8") !== content) throw Error("Regenerate WooCommerce links with bun scripts/legacy-links.ts");
} else {
  writeFileSync(target, content);
}
console.log({ checked, product: checked - recovery, recovery, exceptions: exceptions.size });
