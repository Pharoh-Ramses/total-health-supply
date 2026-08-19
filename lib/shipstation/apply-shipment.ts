import type { Payload } from "payload";

import type { Order } from "@/payload-types";

import { trackingUrlFor } from "./tracking";
import { SKIP_SHIPSTATION_SYNC, type ShipStationShipment } from "./types";

export type AppliedShipment = {
  orderId: string;
  trackingNumber: string;
  status: "shipped";
};

function shipmentIdentity(shipment: ShipStationShipment): string | null {
  if (typeof shipment.shipmentId === "number") {
    return `ss:${shipment.shipmentId}`;
  }

  const tracking = shipment.trackingNumber?.trim();
  return tracking ? `trk:${tracking}` : null;
}

export function mergeShipments(
  existing: NonNullable<Order["shipments"]>,
  incoming: ShipStationShipment,
): NonNullable<Order["shipments"]> {
  const trackingNumber = incoming.trackingNumber?.trim();
  if (!trackingNumber || incoming.voided) {
    return existing;
  }

  const identity = shipmentIdentity(incoming);
  const nextRow = {
    shipstationShipmentId:
      typeof incoming.shipmentId === "number" ? incoming.shipmentId : undefined,
    trackingNumber,
    carrier: incoming.carrierCode?.trim() || undefined,
    serviceCode: incoming.serviceCode?.trim() || undefined,
    trackingUrl:
      trackingUrlFor(incoming.carrierCode, trackingNumber) ?? undefined,
    shippedAt: incoming.shipDate || incoming.createDate || new Date().toISOString(),
  };

  const next = [...existing];
  const index = next.findIndex((row) => {
    if (
      nextRow.shipstationShipmentId != null &&
      row.shipstationShipmentId === nextRow.shipstationShipmentId
    ) {
      return true;
    }

    return identity != null && row.trackingNumber === trackingNumber;
  });

  if (index >= 0) {
    next[index] = { ...next[index], ...nextRow };
  } else {
    next.push(nextRow);
  }

  return next;
}

export async function applyShipStationShipment(
  payload: Payload,
  shipment: ShipStationShipment,
): Promise<AppliedShipment | null> {
  if (shipment.voided || !shipment.trackingNumber?.trim()) {
    return null;
  }

  const where = [];
  if (typeof shipment.orderId === "number") {
    where.push({ shipstationOrderId: { equals: shipment.orderId } });
  }
  if (shipment.orderKey?.trim()) {
    where.push({ orderKey: { like: `${shipment.orderKey.trim()}%` } });
  }
  if (shipment.orderNumber?.trim()) {
    where.push({ orderNumber: { equals: shipment.orderNumber.trim() } });
  }

  if (where.length === 0) {
    return null;
  }

  const found = await payload.find({
    collection: "orders",
    depth: 0,
    limit: 1,
    overrideAccess: true,
    where: { or: where },
  });

  const order = found.docs[0] as Order | undefined;
  if (!order) {
    return null;
  }

  const trackingNumber = shipment.trackingNumber.trim();
  const shipments = mergeShipments(order.shipments ?? [], shipment);
  const latest = shipments[shipments.length - 1];
  const now = new Date().toISOString();
  const alreadyShipped =
    order.status === "shipped" || order.status === "completed";

  await payload.update({
    collection: "orders",
    id: order.id,
    overrideAccess: true,
    context: { [SKIP_SHIPSTATION_SYNC]: true },
    data: {
      shipments,
      trackingNumber: latest?.trackingNumber ?? trackingNumber,
      trackingUrl: latest?.trackingUrl ?? trackingUrlFor(shipment.carrierCode, trackingNumber),
      carrier: latest?.carrier ?? shipment.carrierCode ?? undefined,
      serviceCode: latest?.serviceCode ?? shipment.serviceCode ?? undefined,
      shippedAt: latest?.shippedAt ?? now,
      status: alreadyShipped ? order.status : "shipped",
      dateModified: now,
    },
  });

  if (!alreadyShipped) {
    const purchases = await payload.find({
      collection: "purchases",
      depth: 0,
      limit: 100,
      overrideAccess: true,
      pagination: false,
      where: { order: { equals: order.id } },
    });

    for (const purchase of purchases.docs) {
      await payload.update({
        collection: "purchases",
        id: purchase.id,
        overrideAccess: true,
        data: { orderStatus: "shipped" },
      });
    }
  }

  return {
    orderId: order.id,
    trackingNumber,
    status: "shipped",
  };
}
