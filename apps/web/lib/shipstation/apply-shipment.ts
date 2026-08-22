import { trackingUrlFor } from "./tracking";
import type { ShipStationShipment } from "./types";

export type StorefrontShipment = {
  shipstationShipmentId?: number;
  trackingNumber: string;
  carrier?: string;
  serviceCode?: string;
  trackingUrl?: string;
  shippedAt?: string;
};

function shipmentIdentity(shipment: ShipStationShipment): string | null {
  if (typeof shipment.shipmentId === "number") {
    return `ss:${shipment.shipmentId}`;
  }

  const tracking = shipment.trackingNumber?.trim();
  return tracking ? `trk:${tracking}` : null;
}

export function mergeShipments(
  existing: StorefrontShipment[],
  incoming: ShipStationShipment,
): StorefrontShipment[] {
  const trackingNumber = incoming.trackingNumber?.trim();
  if (!trackingNumber || incoming.voided) {
    return existing;
  }

  const identity = shipmentIdentity(incoming);
  const nextRow: StorefrontShipment = {
    shipstationShipmentId:
      typeof incoming.shipmentId === "number" ? incoming.shipmentId : undefined,
    trackingNumber,
    carrier: incoming.carrierCode?.trim() || undefined,
    serviceCode: incoming.serviceCode?.trim() || undefined,
    trackingUrl:
      trackingUrlFor(incoming.carrierCode, trackingNumber) ?? undefined,
    shippedAt:
      incoming.shipDate || incoming.createDate || new Date().toISOString(),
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
