import assert from "node:assert/strict";
import {
  paymentOutcome,
  readPaymentAttempt,
} from "../lib/checkout/payment-attempt";
import { packagingFromDescription } from "../lib/catalog/packaging";
import { mapCatalogDetail } from "../lib/catalog/mappers";

assert.deepEqual(
  paymentOutcome({ error: "Order save failed", paymentId: "paid-1" }),
  { kind: "received", paymentId: "paid-1" },
);
assert.deepEqual(paymentOutcome({ error: "Connection lost" }), {
  kind: "unknown",
});
assert.deepEqual(paymentOutcome(null), { kind: "unknown" });
assert.deepEqual(
  paymentOutcome({ outcome: "not_charged", error: "Card declined" }),
  { kind: "not_charged", message: "Card declined" },
);
assert.deepEqual(readPaymentAttempt('{"kind":"pending","key":"attempt-1"}'), {
  kind: "pending",
  key: "attempt-1",
});
assert.deepEqual(
  readPaymentAttempt(
    '{"kind":"received","key":"attempt-1","paymentId":"paid-1"}',
  ),
  { kind: "received", key: "attempt-1", paymentId: "paid-1" },
);
assert.equal(readPaymentAttempt('{"kind":"received","key":"attempt-1"}'), null);
assert.equal(readPaymentAttempt("bad json"), null);
assert.equal(
  packagingFromDescription(
    "<table><tr><td><b>Packaging</b></td><td>Box of 100 (Case of 1000)</td></tr></table>",
  ),
  "Box of 100 (Case of 1000)",
);
assert.equal(packagingFromDescription("Sterile syringe, 1 mL"), null);
assert.equal(packagingFromDescription("Pack size: 50 per box"), "50 per box");
const product = mapCatalogDetail({
  skuId: "sku-1",
  sku: "S1",
  title: "Syringe",
  slug: "syringe",
  description: "<table><tr><td>Packaging</td><td>Box of 100</td></tr></table>",
  brand: null,
  distributionClass: "otc",
  imageUrl: null,
  retailPrice: 10,
  advertisedPrice: 10,
  available: 0,
});
assert.equal(product.shortDescriptionHtml, null);
assert.ok(product.descriptionHtml?.includes("<table>"));
assert.equal(product.packaging, "Box of 100");
console.log("shopping safety checks passed");
