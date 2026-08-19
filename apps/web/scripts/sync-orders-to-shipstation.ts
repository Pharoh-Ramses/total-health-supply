/**
 * Push unsynced paid Square orders to ShipStation.
 * Run: npx tsx scripts/sync-orders-to-shipstation.ts
 */
import { config as loadEnv } from "dotenv";

import { OPEN_FULFILLMENT_STATUSES } from "../lib/commerce/order-status";
import { getPayloadClient } from "../lib/payload/client";
import { getShipStationConfig } from "../lib/shipstation/config";
import { syncOrderToShipStation } from "../lib/shipstation/sync-order";
import type { Order } from "../payload-types";

loadEnv({ path: ".env.local", quiet: true });
loadEnv({ path: ".env", quiet: true });

async function main(): Promise<void> {
  const config = getShipStationConfig();
  if (!config) {
    throw new Error("Set SHIPSTATION_API_KEY and SHIPSTATION_API_SECRET.");
  }

  const payload = await getPayloadClient();
  const result = await payload.find({
    collection: "orders",
    depth: 1,
    limit: 100,
    overrideAccess: true,
    pagination: false,
    sort: "-dateCreated",
    where: {
      and: [
        { squarePaymentId: { exists: true } },
        { shipstationOrderId: { exists: false } },
        { status: { in: [...OPEN_FULFILLMENT_STATUSES] } },
      ],
    },
  });

  console.log(`[shipstation] Found ${result.docs.length} unsynced Square order(s).`);

  let synced = 0;
  let skipped = 0;
  let failed = 0;

  for (const doc of result.docs as Order[]) {
    const outcome = await syncOrderToShipStation(payload, doc);
    if (outcome.status === "synced") {
      synced += 1;
      console.log(`  synced ${doc.orderNumber ?? doc.id} → ${outcome.shipstationOrderId}`);
    } else if (outcome.status === "skipped") {
      skipped += 1;
      console.log(`  skipped ${doc.orderNumber ?? doc.id} (${outcome.reason})`);
    } else {
      failed += 1;
      console.log(`  error ${doc.orderNumber ?? doc.id}: ${outcome.message}`);
    }
  }

  console.log("[shipstation] Done", { synced, skipped, failed });
  process.exit(failed > 0 ? 1 : 0);
}

main().catch((error) => {
  console.error("[shipstation] backfill failed", error);
  process.exit(1);
});
