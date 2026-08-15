/**
 * Lightweight sanity checks for purchase pattern aggregation.
 * Run: npx tsx scripts/verify-purchase-patterns.ts
 */
import assert from "node:assert/strict";

import {
  aggregatePurchasePatterns,
  buildAccountInsights,
  suggestFrequencyFromMedianDays,
} from "../lib/commerce/purchase-patterns";
import type { PortalPurchase } from "../lib/payload/commerce-types";

function purchase(
  overrides: Partial<PortalPurchase> & Pick<PortalPurchase, "id" | "name">,
): PortalPurchase {
  return {
    sku: "SKU-1",
    quantity: 2,
    total: 20,
    datePurchased: "2026-06-01T12:00:00.000Z",
    orderId: "order-1",
    orderNumber: "1001",
    productId: "prod-1",
    productSlug: "nitrile-gloves",
    productType: "simple",
    variationWooCommerceId: null,
    stockStatus: "instock",
    canReorder: true,
    ...overrides,
  };
}

const purchases: PortalPurchase[] = [
  purchase({
    id: "p1",
    name: "Nitrile Gloves",
    datePurchased: "2026-01-01T12:00:00.000Z",
    orderId: "o1",
    total: 20,
  }),
  purchase({
    id: "p2",
    name: "Nitrile Gloves",
    datePurchased: "2026-01-15T12:00:00.000Z",
    orderId: "o2",
    total: 30,
    quantity: 3,
  }),
  purchase({
    id: "p3",
    name: "Nitrile Gloves",
    datePurchased: "2026-01-29T12:00:00.000Z",
    orderId: "o3",
    total: 20,
  }),
  purchase({
    id: "p4",
    name: "Alcohol Prep Pads",
    productId: "prod-2",
    productSlug: "alcohol-pads",
    sku: "SKU-2",
    datePurchased: "2026-07-01T12:00:00.000Z",
    orderId: "o4",
    total: 10,
    quantity: 1,
  }),
];

assert.equal(suggestFrequencyFromMedianDays(7), "weekly");
assert.equal(suggestFrequencyFromMedianDays(14), "biweekly");
assert.equal(suggestFrequencyFromMedianDays(30), "monthly");
assert.equal(suggestFrequencyFromMedianDays(null), null);

const patterns = aggregatePurchasePatterns(purchases);
assert.equal(patterns.length, 2);
assert.equal(patterns[0]?.name, "Nitrile Gloves");
assert.equal(patterns[0]?.timesOrdered, 3);
assert.equal(patterns[0]?.totalQuantity, 7);
assert.equal(patterns[0]?.suggestedFrequency, "biweekly");
assert.equal(patterns[0]?.lastPurchaseId, "p3");

const insights = buildAccountInsights({
  purchases,
  orderCount: 4,
  now: new Date("2026-08-01T12:00:00.000Z"),
});

assert.equal(insights.uniqueProducts, 2);
assert.equal(insights.ordersLast90Days, 1);
assert.equal(insights.spentLast90Days, 10);
assert.equal(insights.suggestedRestocks.length, 1);
assert.equal(insights.suggestedRestocks[0]?.productId, "prod-1");

console.log("purchase-patterns: all checks passed");
