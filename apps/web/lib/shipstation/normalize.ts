import type { ShipStationTrackingRecord } from "./types";

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function text(value: unknown): string | undefined {
  if (typeof value !== "string") {
    return undefined;
  }
  const next = value.trim();
  return next ? next : undefined;
}

function fromLabel(record: Record<string, unknown>): ShipStationTrackingRecord | null {
  if (record.is_return_label === true || record.status === "error") {
    return null;
  }

  return {
    shipstationShipmentId: text(record.label_id),
    orderKey: text(record.external_shipment_id),
    orderNumber: text(record.external_order_id) ?? text(record.shipment_number),
    carrierCode: text(record.carrier_code),
    serviceCode: text(record.service_code),
    trackingNumber: text(record.tracking_number),
    shipDate: text(record.ship_date),
    createDate: text(record.created_at),
    voided: record.voided === true || record.status === "voided",
  };
}

function fromFulfillment(record: Record<string, unknown>): ShipStationTrackingRecord {
  const shipmentNumber = text(record.shipment_number);
  return {
    shipstationShipmentId: text(record.fulfillment_id),
    orderKey: text(record.external_shipment_id) ?? shipmentNumber,
    orderNumber: shipmentNumber,
    carrierCode:
      text(record.carrier_code) ?? text(record.fulfillment_carrier_friendly_name),
    trackingNumber: text(record.tracking_number),
    shipDate: text(record.ship_date),
    createDate: text(record.created_at),
    voided: record.voided === true,
  };
}

function mapRecords(
  values: unknown[],
  read: (record: Record<string, unknown>) => ShipStationTrackingRecord | null,
): ShipStationTrackingRecord[] | null {
  if (!values.every(isRecord)) {
    return null;
  }
  return values
    .map(read)
    .filter((row): row is ShipStationTrackingRecord => row !== null);
}

export function readTrackingRecords(
  payload: unknown,
): ShipStationTrackingRecord[] | null {
  if (!isRecord(payload)) {
    return null;
  }

  if ("labels" in payload) {
    return Array.isArray(payload.labels) ? mapRecords(payload.labels, fromLabel) : null;
  }

  if ("fulfillments" in payload) {
    return Array.isArray(payload.fulfillments)
      ? mapRecords(payload.fulfillments, fromFulfillment)
      : null;
  }

  if ("label_id" in payload) {
    const row = fromLabel(payload);
    return row ? [row] : [];
  }

  if ("fulfillment_id" in payload) {
    return [fromFulfillment(payload)];
  }

  return null;
}
