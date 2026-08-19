/**
 * Sanity checks for ShipStation order push, tracking URLs, and shipment merge.
 * Run: npx tsx scripts/verify-shipstation-unit.ts
 */
import assert from "node:assert/strict";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";

import { ShipmentTracking } from "../components/account/shipment-tracking";
import { orderStatusVariant } from "../lib/commerce/format";
import { mapPortalOrderDetail, mapPortalOrderSummary } from "../lib/payload/commerce-mappers";
import { mergeShipments } from "../lib/shipstation/apply-shipment";
import { isSafeShipStationResourceUrl } from "../lib/shipstation/client";
import type { ShipStationConfig } from "../lib/shipstation/config";
import {
  mapOrderToShipStation,
  shouldPushOrderToShipStation,
  shipStationOrderKey,
} from "../lib/shipstation/map-order";
import { formatCarrierLabel, trackingUrlFor } from "../lib/shipstation/tracking";
import {
  parseShipStationWebhookBody,
  secretsMatch,
  webhookSecretMatches,
} from "../lib/shipstation/webhook";
import type { Order } from "../payload-types";

function baseOrder(overrides: Partial<Order> = {}): Order {
  return {
    id: "ord-ship-1",
    status: "processing",
    orderNumber: "SQ-ABCDEF12",
    orderKey: "square_pay_1",
    squarePaymentId: "pay_1",
    createdVia: "square",
    paymentMethod: "square",
    paymentMethodTitle: "Square",
    customerEmail: "buyer@clinic.example",
    total: 42.5,
    totalTax: 0,
    shippingTotal: 0,
    dateCreated: "2026-08-15T12:00:00.000Z",
    datePaid: "2026-08-15T12:00:01.000Z",
    updatedAt: "2026-08-15T12:00:00.000Z",
    createdAt: "2026-08-15T12:00:00.000Z",
    billing: {
      firstName: "Ada",
      lastName: "Lovelace",
      address1: "1 Market St",
      city: "San Francisco",
      state: "CA",
      postcode: "94105",
      country: "US",
      phone: "555-0100",
    },
    shipping: {
      firstName: "Ada",
      lastName: "Lovelace",
      address1: "1 Market St",
      city: "San Francisco",
      state: "CA",
      postcode: "94105",
      country: "US",
      phone: "555-0100",
    },
    lineItems: [
      {
        id: "line-1",
        name: "Nitrile Gloves",
        sku: "GLV-100",
        quantity: 2,
        price: 21.25,
        total: 42.5,
        product: {
          id: "prod-1",
          slug: "nitrile-gloves",
          productType: "simple",
          weight: "0.5",
          updatedAt: "2026-08-15T12:00:00.000Z",
          createdAt: "2026-08-15T12:00:00.000Z",
        } as NonNullable<Order["lineItems"]>[number]["product"],
      },
    ],
    ...overrides,
  } as Order;
}

const config: ShipStationConfig = {
  apiKey: "key",
  apiSecret: "secret",
  apiBaseUrl: "https://ssapi.shipstation.com",
  storeId: 99,
  webhookSecret: "hook-secret",
  syncSandbox: false,
};

assert.deepEqual(shouldPushOrderToShipStation(baseOrder(), config), { ok: true });
assert.equal(
  shouldPushOrderToShipStation(baseOrder(), null).reason,
  "not_configured",
);
assert.equal(
  shouldPushOrderToShipStation(
    baseOrder({ squarePaymentId: null, createdVia: "checkout", wooCommerceId: 12 }),
    config,
  ).reason,
  "not_square",
);
assert.equal(
  shouldPushOrderToShipStation(
    baseOrder({ paymentMethodTitle: "Square (Sandbox)" }),
    config,
  ).reason,
  "sandbox",
);
assert.deepEqual(
  shouldPushOrderToShipStation(
    baseOrder({ paymentMethodTitle: "Square (Sandbox)" }),
    { ...config, syncSandbox: true },
  ),
  { ok: true },
);
assert.equal(
  shouldPushOrderToShipStation(
    baseOrder({ shipstationOrderId: 555, shipstationSyncError: null }),
    config,
  ).reason,
  "already_synced",
);
assert.deepEqual(
  shouldPushOrderToShipStation(
    baseOrder({
      shipstationOrderId: undefined,
      shipstationSyncError: "ShipStation API 500",
    }),
    config,
  ),
  { ok: true },
);
assert.equal(
  shouldPushOrderToShipStation(baseOrder({ status: "completed" }), config).reason,
  "not_open",
);
assert.equal(
  shouldPushOrderToShipStation(
    baseOrder({ shipping: { firstName: "Ada", lastName: "Lovelace" } }),
    config,
  ).reason,
  "missing_ship_to",
);

const mapped = mapOrderToShipStation(baseOrder(), config);
assert.equal(mapped.orderNumber, "SQ-ABCDEF12");
assert.equal(mapped.orderKey, "square_pay_1");
assert.equal(shipStationOrderKey(baseOrder()), "square_pay_1");
assert.equal(mapped.orderStatus, "awaiting_shipment");
assert.equal(mapped.shipTo.name, "Ada Lovelace");
assert.equal(mapped.shipTo.street1, "1 Market St");
assert.equal(mapped.shipTo.country, "US");
assert.equal(mapped.shipTo.residential, true);
assert.equal(mapped.items[0]?.sku, "GLV-100");
assert.equal(mapped.items[0]?.quantity, 2);
assert.equal(mapped.items[0]?.weight?.value, 8);
assert.equal(mapped.items[0]?.weight?.units, "ounces");
assert.equal(mapped.advancedOptions?.storeId, 99);
assert.equal(mapped.advancedOptions?.customField1, "ord-ship-1");
assert.match(mapped.internalNotes ?? "", /Square payment pay_1/);
assert.equal(mapped.customerNotes, undefined);

const receiptNote = mapOrderToShipStation(
  baseOrder({
    customerNote: "Square receipt: https://squareup.com/receipt/preview/abc",
  }),
  config,
);
assert.equal(receiptNote.customerNotes, undefined);

const realNote = mapOrderToShipStation(
  baseOrder({ customerNote: "Leave at the loading dock." }),
  config,
);
assert.equal(realNote.customerNotes, "Leave at the loading dock.");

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

const shipped = mapPortalOrderDetail(
  baseOrder({
    status: "shipped",
    trackingNumber: "1Z999",
    trackingUrl: "https://www.ups.com/track?tracknum=1Z999",
    carrier: "ups",
    shippedAt: "2026-08-16T00:00:00.000Z",
    shipments: [
      {
        id: "shp-1",
        trackingNumber: "1Z999",
        trackingUrl: "https://www.ups.com/track?tracknum=1Z999",
        carrier: "ups",
        shippedAt: "2026-08-16T00:00:00.000Z",
      },
    ],
  }),
);
assert.equal(shipped.trackingNumber, "1Z999");
assert.equal(shipped.shipments.length, 1);
assert.equal(orderStatusVariant("shipped"), "success");
assert.equal(orderStatusVariant("packed"), "warning");

const summary = mapPortalOrderSummary(
  baseOrder({ trackingNumber: "1Z999", trackingUrl: "https://www.ups.com/track?tracknum=1Z999" }),
);
assert.equal(summary.trackingNumber, "1Z999");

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
