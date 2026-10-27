import { trackingUrlFor } from "./tracking";
import type { ShipStationTrackingRecord } from "./types";

export type StorefrontShipment = {
  shipstationShipmentId?: string;
  trackingNumber: string;
  carrier?: string;
  serviceCode?: string;
  trackingUrl?: string;
  shippedAt?: string;
};

function shipmentIdentity(shipment: ShipStationTrackingRecord): string | null {
  if (shipment.shipstationShipmentId) {
    return `ss:${shipment.shipstationShipmentId}`;
  }

  const tracking = shipment.trackingNumber?.trim();
  return tracking ? `trk:${tracking}` : null;
}

export function mergeShipments(
  existing: StorefrontShipment[],
  incoming: ShipStationTrackingRecord,
): StorefrontShipment[] {
  const trackingNumber = incoming.trackingNumber?.trim();
  if (!trackingNumber || incoming.voided) {
    return existing;
  }

  const identity = shipmentIdentity(incoming);
  const nextRow: StorefrontShipment = {
    shipstationShipmentId: incoming.shipstationShipmentId,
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
      nextRow.shipstationShipmentId &&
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
