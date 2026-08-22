/**
 * Sanity checks for ShipStation tracking helpers and webhook parsing.
 * Run: npx tsx scripts/verify-shipstation-unit.ts
 */
import assert from "node:assert/strict";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";

import { ShipmentTracking } from "../components/account/shipment-tracking";
import { orderStatusVariant } from "../lib/commerce/format";
import { mergeShipments } from "../lib/shipstation/apply-shipment";
import { isSafeShipStationResourceUrl } from "../lib/shipstation/client";
import { formatCarrierLabel, trackingUrlFor } from "../lib/shipstation/tracking";
import {
  parseShipStationWebhookBody,
  secretsMatch,
  webhookSecretMatches,
} from "../lib/shipstation/webhook";

assert.equal(
  trackingUrlFor("stamps_com", "9400111899561704681189"),
  "https://tools.usps.com/go/TrackConfirmAction?tLabels=9400111899561704681189",
);
assert.equal(
  trackingUrlFor("ups", "1Z999"),
  "https://www.ups.com/track?tracknum=1Z999",
);
assert.equal(
  trackingUrlFor("fedex", "123 456"),
  "https://www.fedex.com/fedextrack/?trknbr=123%20456",
);
assert.equal(formatCarrierLabel("stamps_com"), "USPS");
assert.equal(formatCarrierLabel("fedex"), "FedEx");

const merged = mergeShipments([], {
  shipmentId: 9,
  trackingNumber: "1Z999",
  carrierCode: "ups",
  serviceCode: "ups_ground",
  shipDate: "2026-08-16",
});
assert.equal(merged.length, 1);
assert.equal(merged[0]?.trackingNumber, "1Z999");
assert.equal(merged[0]?.carrier, "ups");
assert.match(merged[0]?.trackingUrl ?? "", /ups\.com/);

const mergedAgain = mergeShipments(merged, {
  shipmentId: 9,
  trackingNumber: "1Z999",
  carrierCode: "ups",
});
assert.equal(mergedAgain.length, 1);

const ignoredVoid = mergeShipments(merged, {
  shipmentId: 10,
  trackingNumber: "VOIDME",
  voided: true,
});
assert.equal(ignoredVoid.length, 1);

assert.deepEqual(
  parseShipStationWebhookBody({
    resource_url: "https://ssapi.shipstation.com/shipments?batchId=1",
    resource_type: "SHIP_NOTIFY",
  }),
  {
    resource_url: "https://ssapi.shipstation.com/shipments?batchId=1",
    resource_type: "SHIP_NOTIFY",
  },
);
assert.equal(parseShipStationWebhookBody({ resource_url: "x" }), null);
assert.equal(webhookSecretMatches("hook-secret", "hook-secret"), true);
assert.equal(webhookSecretMatches("nope", "hook-secret"), false);
assert.equal(webhookSecretMatches(null, "hook-secret"), false);
assert.equal(webhookSecretMatches("hook-secret", null), false);
assert.equal(secretsMatch("abc", "abc"), true);
assert.equal(secretsMatch("abc", "abd"), false);

process.env.SHIPSTATION_API_KEY = "unit-key";
process.env.SHIPSTATION_API_SECRET = "unit-secret";
assert.equal(
  isSafeShipStationResourceUrl(
    "https://ssapi.shipstation.com/shipments?batchId=1",
  ),
  true,
);
assert.equal(
  isSafeShipStationResourceUrl("https://evil.example/shipments"),
  false,
);
assert.equal(
  isSafeShipStationResourceUrl("http://ssapi.shipstation.com/shipments"),
  false,
);

assert.equal(orderStatusVariant("shipped"), "success");
assert.equal(orderStatusVariant("packed"), "warning");

const trackingHtml = renderToStaticMarkup(
  createElement(ShipmentTracking, {
    shipments: [
      {
        trackingNumber: "1Z999",
        trackingUrl: "https://www.ups.com/track?tracknum=1Z999",
        carrier: "ups",
        shippedAt: "2026-08-16T00:00:00.000Z",
      },
    ],
  }),
);
assert.match(trackingHtml, /UPS/);
assert.match(trackingHtml, /1Z999/);
assert.match(trackingHtml, /href="https:\/\/www\.ups\.com\/track\?tracknum=1Z999"/);
assert.match(trackingHtml, /noopener/);

const emptyHtml = renderToStaticMarkup(
  createElement(ShipmentTracking, { shipments: [] }),
);
assert.equal(emptyHtml, "");

console.log("shipstation-unit: all checks passed");
