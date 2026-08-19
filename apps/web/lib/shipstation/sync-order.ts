import type { CollectionAfterChangeHook, Payload } from "payload";

import type { Order } from "@/payload-types";

import { getShipStationConfig } from "./config";
import { createOrUpdateShipStationOrder, ShipStationApiError } from "./client";
import { mapOrderToShipStation, shouldPushOrderToShipStation } from "./map-order";
import { SKIP_SHIPSTATION_SYNC } from "./types";

type SyncResult =
  | { status: "skipped"; reason: string }
  | { status: "synced"; shipstationOrderId: number }
  | { status: "error"; message: string };

function asOrder(doc: unknown): Order {
  return doc as Order;
}

async function loadOrderForSync(
  payload: Payload,
  orderId: string,
): Promise<Order | null> {
  try {
    return (await payload.findByID({
      collection: "orders",
      id: orderId,
      depth: 1,
      overrideAccess: true,
    })) as Order;
  } catch {
    return null;
  }
}

export async function syncOrderToShipStation(
  payload: Payload,
  orderOrId: Order | string,
): Promise<SyncResult> {
  const config = getShipStationConfig();
  const order =
    typeof orderOrId === "string"
      ? await loadOrderForSync(payload, orderOrId)
      : orderOrId;

  if (!order) {
    return { status: "skipped", reason: "missing_order" };
  }

  const decision = shouldPushOrderToShipStation(order, config);
  if (!decision.ok) {
    return { status: "skipped", reason: decision.reason };
  }

  if (!config) {
    return { status: "skipped", reason: "not_configured" };
  }

  try {
    const created = await createOrUpdateShipStationOrder(
      mapOrderToShipStation(order, config),
    );

    if (typeof created.orderId !== "number") {
      throw new Error("ShipStation did not return an orderId.");
    }

    await payload.update({
      collection: "orders",
      id: order.id,
      overrideAccess: true,
      context: { [SKIP_SHIPSTATION_SYNC]: true },
      data: {
        shipstationOrderId: created.orderId,
        shipstationSyncedAt: new Date().toISOString(),
        shipstationSyncError: null,
        dateModified: new Date().toISOString(),
      },
    });

    return { status: "synced", shipstationOrderId: created.orderId };
  } catch (error) {
    const message =
      error instanceof ShipStationApiError
        ? error.message
        : error instanceof Error
          ? error.message
          : "ShipStation sync failed.";

    try {
      await payload.update({
        collection: "orders",
        id: order.id,
        overrideAccess: true,
        context: { [SKIP_SHIPSTATION_SYNC]: true },
        data: {
          shipstationSyncError: message.slice(0, 500),
          dateModified: new Date().toISOString(),
        },
      });
    } catch (persistError) {
      console.error(
        "[shipstation] Failed to persist sync error",
        persistError,
      );
    }

    console.error("[shipstation] Order sync failed", {
      orderId: order.id,
      orderNumber: order.orderNumber,
      message,
    });

    return { status: "error", message };
  }
}

export const syncOrderToShipStationHook: CollectionAfterChangeHook = async ({
  doc,
  req,
  context,
  operation,
}) => {
  if (context?.[SKIP_SHIPSTATION_SYNC]) {
    return doc;
  }

  // Square checkout pushes from the payment route via after() so the
  // customer response is not blocked on ShipStation. Saving an order in
  // admin retries a failed or skipped sync.
  if (operation === "create") {
    return doc;
  }

  await syncOrderToShipStation(req.payload, asOrder(doc));
  return doc;
};
