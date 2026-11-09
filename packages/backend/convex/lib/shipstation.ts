import { v, type Infer } from "convex/values";

export const SHIPSTATION_LEASE_MS = 60_000;
export const SHIPSTATION_REQUEST_TIMEOUT_MS = 15_000;
const DEFAULT_SHIPSTATION_API_URL = "https://api.shipstation.com";

export const shipstationJobStateV = v.union(
  v.object({ kind: v.literal("queued"), notBefore: v.number() }),
  v.object({ kind: v.literal("sending"), attempt: v.number(), leaseUntil: v.number(), mode: v.union(v.literal("create"), v.literal("lookup")) }),
  v.object({ kind: v.literal("unknown"), attempt: v.number(), since: v.number() }),
  v.object({ kind: v.literal("created"), shipmentId: v.string(), at: v.number() }),
  v.object({ kind: v.literal("rejected"), attempt: v.number(), message: v.string() }),
  v.object({ kind: v.literal("withdrawn"), at: v.number(), note: v.optional(v.string()) }),
);
export type ShipstationJobState = Infer<typeof shipstationJobStateV>;

export type PushLine = { sku: string; title: string; quantity: number; unitPrice: number; weightOz: number };

export type PushOrder = {
  externalShipmentId: string;
  shipmentNumber: string;
  shipTo: {
    name: string;
    address1: string;
    address2?: string;
    city: string;
    state: string;
    postcode: string;
    country: string;
  };
  lines: PushLine[];
};

export type ShipStationShipmentPayload = {
  external_shipment_id: string;
  shipment_number: string;
  external_order_id: string;
  validate_address: "no_validation";
  ship_to: {
    name: string;
    address_line1: string;
    address_line2?: string;
    city_locality: string;
    state_province: string;
    postal_code: string;
    country_code: string;
    address_residential_indicator: "unknown";
  };
  warehouse_id: string;
  store_id?: string;
  items: Array<{ external_order_item_id: string; sku: string; name: string; quantity: number; unit_price: number }>;
  packages: Array<{ weight: { value: number; unit: "ounce" } }>;
};

export function shipstationBase(apiUrl: string | undefined): string {
  return (apiUrl?.trim() || DEFAULT_SHIPSTATION_API_URL).replace(/\/+$/, "");
}

export function packageWeightOunces(lines: PushLine[]): number {
  const total = lines.reduce((sum, line) => sum + line.weightOz * line.quantity, 0);
  return Math.round(total * 100) / 100;
}

export function buildShipmentBody(
  order: PushOrder,
  options: { warehouseId: string; storeId?: string | null },
): { shipments: ShipStationShipmentPayload[] } {
  const address2 = order.shipTo.address2?.trim();
  const storeId = options.storeId?.trim();
  const shipment: ShipStationShipmentPayload = {
    external_shipment_id: order.externalShipmentId,
    shipment_number: order.shipmentNumber,
    external_order_id: order.shipmentNumber,
    validate_address: "no_validation",
    ship_to: {
      name: order.shipTo.name,
      address_line1: order.shipTo.address1,
      ...(address2 ? { address_line2: address2 } : {}),
      city_locality: order.shipTo.city,
      state_province: order.shipTo.state,
      postal_code: order.shipTo.postcode,
      country_code: order.shipTo.country.trim() || "US",
      address_residential_indicator: "unknown",
    },
    warehouse_id: options.warehouseId,
    ...(storeId ? { store_id: storeId } : {}),
    items: order.lines.map((line, index) => ({
      external_order_item_id: `${index + 1}:${line.sku}`,
      sku: line.sku,
      name: line.title,
      quantity: line.quantity,
      unit_price: line.unitPrice,
    })),
    packages: [{ weight: { value: packageWeightOunces(order.lines), unit: "ounce" } }],
  };
  return { shipments: [shipment] };
}

export type CreateOutcome =
  | { kind: "created"; shipmentId: string }
  | { kind: "rejected"; message: string }
  | { kind: "unknown"; message: string };

export type LookupOutcome = { kind: "found"; shipmentId: string } | { kind: "absent" } | { kind: "unknown"; message: string };

/** Reads a create-shipments reply. A 2xx without a shipment id is ambiguous, not a rejection. */
export function readCreateReply(status: number, text: string): CreateOutcome {
  if (status === 408 || status === 429 || status >= 500) return { kind: "unknown", message: `ShipStation ${status}` };
  const json = parseJson(text);
  if (status >= 400) return { kind: "rejected", message: `ShipStation ${status}: ${errorText(json) ?? text.slice(0, 300)}` };
  if (!isRecord(json) || !Array.isArray(json.shipments)) return { kind: "unknown", message: "ShipStation reply was not readable." };
  const first: unknown = json.shipments[0];
  const errors = isRecord(first) ? errorText(first.errors) : null;
  if (json.has_errors === true || errors) return { kind: "rejected", message: errors ?? "ShipStation reported errors." };
  const id = isRecord(first) ? first.shipment_id : undefined;
  if (typeof id !== "string" || id.trim() === "") return { kind: "unknown", message: "ShipStation reply had no shipment id." };
  return { kind: "created", shipmentId: id.trim() };
}

export function readLookupReply(status: number, text: string): LookupOutcome {
  if (status === 404) return { kind: "absent" };
  if (status !== 200) return { kind: "unknown", message: `ShipStation lookup ${status}` };
  const json = parseJson(text);
  if (isRecord(json) && typeof json.shipment_id === "string" && json.shipment_id.trim() !== "") {
    return { kind: "found", shipmentId: json.shipment_id.trim() };
  }
  return { kind: "unknown", message: "ShipStation lookup reply was not readable." };
}

function errorText(errors: unknown): string | null {
  if (typeof errors === "string" && errors.trim()) return errors.trim();
  if (isRecord(errors) && Array.isArray(errors.errors)) return errorText(errors.errors);
  if (!Array.isArray(errors)) return null;
  const messages = errors.flatMap((item) => {
    if (typeof item === "string" && item.trim()) return [item.trim()];
    if (isRecord(item) && typeof item.message === "string" && item.message.trim()) return [item.message.trim()];
    return [];
  });
  return messages.length > 0 ? messages.join("; ").slice(0, 300) : null;
}

function parseJson(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
