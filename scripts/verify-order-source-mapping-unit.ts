/**
 * Sanity checks for order source badges used in the unified order history.
 * Run: npx tsx scripts/verify-order-source-mapping-unit.ts
 */
import assert from "node:assert/strict";

import { mapPortalOrderSummary } from "../lib/payload/commerce-mappers";
import type { Order } from "../payload-types";

function baseOrder(overrides: Partial<Order>): Order {
  return {
    id: "ord-1",
    status: "processing",
    updatedAt: "2026-08-01T00:00:00.000Z",
    createdAt: "2026-08-01T00:00:00.000Z",
    lineItems: [
      {
        id: "line-1",
        name: "Test SKU",
        quantity: 1,
        product: {
          id: "prod-1",
          slug: "test-sku",
          productType: "simple",
          updatedAt: "2026-08-01T00:00:00.000Z",
          createdAt: "2026-08-01T00:00:00.000Z",
        } as Order["lineItems"] extends (infer T)[] | null | undefined
          ? T extends { product?: infer P }
            ? P
            : never
          : never,
      },
    ],
    ...overrides,
  } as Order;
}

const sandbox = mapPortalOrderSummary(
  baseOrder({
    orderNumber: "SQ-SANDBOX",
    createdVia: "square",
    paymentMethod: "square",
    paymentMethodTitle: "Square (Sandbox)",
    squarePaymentId: "sandbox-pay-1",
  }),
);
assert.equal(sandbox.source, "square_sandbox");

const live = mapPortalOrderSummary(
  baseOrder({
    orderNumber: "SQ-LIVE",
    createdVia: "square",
    paymentMethod: "square",
    paymentMethodTitle: "Square",
    squarePaymentId: "pay-1",
  }),
);
assert.equal(live.source, "square");

const woo = mapPortalOrderSummary(
  baseOrder({
    orderNumber: "102547",
    wooCommerceId: 102547,
    createdVia: "checkout",
    paymentMethodTitle: "Pay by Card",
  }),
);
assert.equal(woo.source, "woocommerce");

console.log("order-source-mapping-unit: all checks passed");
