/**
 * Sanity checks for order source badges used in the unified order history.
 * Run: npx tsx scripts/verify-order-source-mapping-unit.ts
 */
import assert from "node:assert/strict";

import { formatOrderSource } from "../lib/commerce/format";
import { mapPortalOrderSummary } from "../lib/commerce/queries";

const line = {
  sku: "GLV-100",
  title: "Nitrile Gloves",
  slug: "nitrile-gloves",
  quantity: 1,
  unitPrice: 12.5,
  lineTotal: 12.5,
  purchaseType: "one_time" as const,
};

const sandbox = mapPortalOrderSummary({
  _id: "ord-sandbox",
  orderNumber: "SQ-SANDBOX",
  status: "processing",
  createdAt: Date.parse("2026-08-01T00:00:00.000Z"),
  total: 12.5,
  environment: "sandbox",
  lineItems: [line],
});
assert.equal(sandbox.source, "square_sandbox");
assert.equal(formatOrderSource(sandbox.source), "Square (Sandbox)");

const live = mapPortalOrderSummary({
  _id: "ord-live",
  orderNumber: "SQ-LIVE",
  status: "processing",
  createdAt: Date.parse("2026-08-01T00:00:00.000Z"),
  total: 12.5,
  environment: "live",
  lineItems: [line],
});
assert.equal(live.source, "square");
assert.equal(formatOrderSource(live.source), "Square");
assert.equal(formatOrderSource("woocommerce"), "Store order");

console.log("order-source-mapping-unit: all checks passed");
