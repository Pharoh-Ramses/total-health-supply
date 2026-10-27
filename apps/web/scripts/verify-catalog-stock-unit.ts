/**
 * THS storefront stock display: active catalog rows are in stock.
 * Run: npx tsx scripts/verify-catalog-stock-unit.ts
 */
import assert from "node:assert/strict";

import {
  mapCatalogDetail,
  mapCatalogListItem,
  stockStatusFromAvailability,
} from "../lib/catalog/mappers";
import { thsCatalogStockQuery } from "../lib/catalog/queries";
import { productJsonLd } from "../lib/seo/json-ld";

assert.equal(stockStatusFromAvailability(0), "instock");
assert.equal(stockStatusFromAvailability(-4), "instock");
assert.equal(stockStatusFromAvailability(18), "instock");

const zeroAvailable = {
  skuId: "sku_zero",
  sku: "GAU-ZERO",
  title: "Gauze with no warehouse quantity",
  slug: "gauze-zero",
  description: "Sterile gauze",
  brand: "Acme",
  distributionClass: "otc" as const,
  imageUrl: null,
  retailPrice: 12,
  advertisedPrice: 9.5,
  available: 0,
};

const listItem = mapCatalogListItem(zeroAvailable);
assert.equal(listItem.stockStatus, "instock");
assert.equal(listItem.price, 9.5);
assert.equal(listItem.sku, "GAU-ZERO");

const detail = mapCatalogDetail(zeroAvailable);
assert.equal(detail.stockStatus, "instock");
assert.equal(detail.stockQuantity, 0);
assert.equal(detail.manageStock, false);
assert.equal(detail.stockStatus === "outofstock", false);

const inWarehouse = mapCatalogDetail({ ...zeroAvailable, available: 6 });
assert.equal(inWarehouse.stockStatus, "instock");
assert.equal(inWarehouse.stockQuantity, 6);
assert.equal(inWarehouse.manageStock, true);

const offer = productJsonLd({
  name: detail.title,
  sku: detail.sku,
  path: `/products/${detail.slug}`,
  price: detail.price,
  stockStatus: detail.stockStatus,
}).offers as { availability: string };
assert.equal(offer.availability, "https://schema.org/InStock");

assert.equal(thsCatalogStockQuery(null), "active");
assert.equal(thsCatalogStockQuery("instock"), "active");
assert.equal(thsCatalogStockQuery("outofstock"), "none");
assert.equal(thsCatalogStockQuery("onbackorder"), "none");

console.log("catalog stock display checks passed");
