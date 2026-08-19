/**
 * Verify order-source mapping against live Payload data (read-only).
 * Run: npx tsx scripts/verify-order-source-mapping.ts
 */
import "dotenv/config";

import { getPayloadClient } from "../lib/payload/client";
import { mapPortalOrderSummary } from "../lib/payload/commerce-mappers";
import type { Order } from "../payload-types";

async function main() {
  const payload = await getPayloadClient();

  const [recent, squareLike] = await Promise.all([
    payload.find({
      collection: "orders",
      depth: 1,
      limit: 10,
      overrideAccess: true,
      sort: "-dateCreated",
    }),
    payload.find({
      collection: "orders",
      depth: 1,
      limit: 20,
      overrideAccess: true,
      sort: "-dateCreated",
      where: {
        or: [
          { createdVia: { equals: "square" } },
          { paymentMethod: { equals: "square" } },
          { squarePaymentId: { exists: true } },
        ],
      },
    }),
  ]);

  const counts: Record<string, number> = {};
  console.log("Recent orders:");
  for (const doc of recent.docs as Order[]) {
    const summary = mapPortalOrderSummary(doc);
    counts[summary.source] = (counts[summary.source] ?? 0) + 1;
    console.log(
      [
        summary.orderNumber ?? summary.id.slice(0, 8),
        summary.source,
        summary.paymentMethodTitle ?? "(none)",
        summary.status,
      ].join(" | "),
    );
  }

  console.log("\nSquare-linked orders:");
  const squareCounts: Record<string, number> = {};
  for (const doc of squareLike.docs as Order[]) {
    const summary = mapPortalOrderSummary(doc);
    squareCounts[summary.source] = (squareCounts[summary.source] ?? 0) + 1;
    console.log(
      [
        summary.orderNumber ?? summary.id.slice(0, 8),
        summary.source,
        summary.paymentMethodTitle ?? "(none)",
        summary.status,
      ].join(" | "),
    );
  }

  console.log("\nRecent source counts:", counts);
  console.log("Square-linked source counts:", squareCounts);
  console.log(
    `Square-linked totalDocs=${squareLike.totalDocs}; recent sample=${recent.docs.length}`,
  );
  process.exit(0);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
