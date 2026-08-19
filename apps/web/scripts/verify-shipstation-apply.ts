/**
 * Live check: apply a ShipStation shipment onto a Payload order.
 * Run: npx tsx scripts/verify-shipstation-apply.ts
 */
import assert from "node:assert/strict";
import { config as loadEnv } from "dotenv";

import { getPayloadClient } from "../lib/payload/client";
import { applyShipStationShipment } from "../lib/shipstation/apply-shipment";
import type { Order } from "../payload-types";

loadEnv({ path: ".env.local", quiet: true });
loadEnv({ path: ".env", quiet: true });

async function main(): Promise<void> {
  if (!process.env.DATABASE_URL?.trim()) {
    throw new Error("DATABASE_URL is required.");
  }

  const payload = await getPayloadClient();
  const suffix = Date.now().toString(36).toUpperCase();
  const orderNumber = `SS-TEST-${suffix}`;
  const orderKey = `square_shipstation_test_${suffix}`;

  const created = (await payload.create({
    collection: "orders",
    overrideAccess: true,
    data: {
      orderNumber,
      orderKey,
      squarePaymentId: `test_ss_${suffix}`,
      createdVia: "square",
      status: "processing",
      currency: "USD",
      customerEmail: "shipstation-test@example.com",
      total: 10,
      dateCreated: new Date().toISOString(),
      datePaid: new Date().toISOString(),
      paymentMethod: "square",
      paymentMethodTitle: "Square",
      shipping: {
        firstName: "Test",
        lastName: "Buyer",
        address1: "1 Market St",
        city: "San Francisco",
        state: "CA",
        postcode: "94105",
        country: "US",
      },
      lineItems: [{ name: "Test SKU", sku: "TEST-1", quantity: 1, price: 10, total: 10 }],
    },
  })) as Order;

  try {
    const applied = await applyShipStationShipment(payload, {
      shipmentId: 424242,
      orderId: 999001,
      orderKey,
      orderNumber,
      trackingNumber: "1ZTESTSHIPSTATION",
      carrierCode: "ups",
      serviceCode: "ups_ground",
      shipDate: "2026-08-15",
      voided: false,
    });

    assert.ok(applied);
    assert.equal(applied?.trackingNumber, "1ZTESTSHIPSTATION");
    assert.equal(applied?.status, "shipped");

    const updated = (await payload.findByID({
      collection: "orders",
      id: created.id,
      depth: 0,
      overrideAccess: true,
    })) as Order;

    assert.equal(updated.status, "shipped");
    assert.equal(updated.trackingNumber, "1ZTESTSHIPSTATION");
    assert.equal(updated.carrier, "ups");
    assert.match(updated.trackingUrl ?? "", /ups\.com\/track/);
    assert.equal(updated.shipments?.length, 1);
    assert.equal(updated.shipments?.[0]?.shipstationShipmentId, 424242);

    const replay = await applyShipStationShipment(payload, {
      shipmentId: 424242,
      orderKey,
      trackingNumber: "1ZTESTSHIPSTATION",
      carrierCode: "ups",
      voided: false,
    });
    assert.ok(replay);

    const afterReplay = (await payload.findByID({
      collection: "orders",
      id: created.id,
      depth: 0,
      overrideAccess: true,
    })) as Order;
    assert.equal(afterReplay.shipments?.length, 1);
    assert.equal(afterReplay.status, "shipped");

    console.log("shipstation-apply: all checks passed", {
      orderId: created.id,
      orderNumber,
    });
  } finally {
    await payload.delete({
      collection: "orders",
      id: created.id,
      overrideAccess: true,
    });
  }

  process.exit(0);
}

main().catch((error) => {
  console.error("shipstation-apply failed", error);
  process.exit(1);
});
