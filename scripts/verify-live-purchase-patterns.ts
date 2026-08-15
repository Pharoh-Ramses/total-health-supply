/**
 * Aggregate real purchase history for one customer with multiple buys.
 * Run: npx tsx scripts/verify-live-purchase-patterns.ts
 */
import "dotenv/config";

import {
  aggregatePurchasePatterns,
  buildAccountInsights,
} from "../lib/commerce/purchase-patterns";
import { getPayloadClient } from "../lib/payload/client";
import { mapPortalPurchase } from "../lib/payload/commerce-mappers";
import type { Purchase } from "../payload-types";

async function main() {
  const payload = await getPayloadClient();
  const result = await payload.find({
    collection: "purchases",
    depth: 2,
    limit: 200,
    overrideAccess: true,
    sort: "-datePurchased",
  });

  const byCustomer = new Map<string, Purchase[]>();
  for (const doc of result.docs as Purchase[]) {
    const customerId =
      typeof doc.customer === "string" ? doc.customer : doc.customer?.id;
    if (!customerId) continue;
    const list = byCustomer.get(customerId) ?? [];
    list.push(doc);
    byCustomer.set(customerId, list);
  }

  let bestId = "";
  let bestCount = 0;
  for (const [id, list] of byCustomer) {
    if (list.length > bestCount) {
      bestId = id;
      bestCount = list.length;
    }
  }

  if (!bestId) {
    console.log("No purchases found to aggregate.");
    process.exit(0);
  }

  const purchases = (byCustomer.get(bestId) ?? []).map(mapPortalPurchase);
  const patterns = aggregatePurchasePatterns(purchases);
  const insights = buildAccountInsights({
    purchases,
    orderCount: new Set(purchases.map((p) => p.orderId).filter(Boolean)).size,
  });

  console.log(`Customer ${bestId}: ${purchases.length} purchase rows`);
  console.log(
    `Patterns=${patterns.length} uniqueProducts=${insights.uniqueProducts} restocks=${insights.suggestedRestocks.length}`,
  );
  for (const pattern of patterns.slice(0, 8)) {
    console.log(
      [
        pattern.name.slice(0, 48),
        `x${pattern.timesOrdered}`,
        `avgQty=${pattern.averageQuantity}`,
        `freq=${pattern.suggestedFrequency ?? "-"}`,
        `reorder=${pattern.canReorder}`,
      ].join(" | "),
    );
  }

  process.exit(0);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
