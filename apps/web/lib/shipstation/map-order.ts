import { OPEN_FULFILLMENT_STATUSES } from "@/lib/commerce/order-status";
import { parseOrderNote } from "@/lib/commerce/order-note";
import type { Order, Product } from "@/payload-types";

import type { ShipStationConfig } from "./config";
import type {
  ShipStationAddress,
  ShipStationCreateOrderRequest,
  ShipStationOrderItem,
  ShipStationWeight,
} from "./types";

export type PushSkipReason =
  | "not_configured"
  | "sandbox"
  | "not_square"
  | "already_synced"
  | "not_open"
  | "missing_ship_to"
  | "migrating";

export type PushDecision =
  | { ok: true }
  | { ok: false; reason: PushSkipReason };

type AddressLike = NonNullable<Order["shipping"]>;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function text(value: unknown): string {
  return typeof value === "string" ? value.trim() : "";
}

function isSandboxOrder(order: Order): boolean {
  const title = (order.paymentMethodTitle ?? "").toLowerCase();
  if (title.includes("sandbox")) {
    return true;
  }

  const createdVia = (order.createdVia ?? "").toLowerCase();
  if (createdVia.includes("sandbox")) {
    return true;
  }

  for (const row of order.metaData ?? []) {
    if (row.key === "square_environment" && String(row.value ?? "") === "sandbox") {
      return true;
    }
  }

  return false;
}

export function isNativeSquareOrder(order: Order): boolean {
  return Boolean(order.squarePaymentId);
}

export function shouldPushOrderToShipStation(
  order: Order,
  config: ShipStationConfig | null,
): PushDecision {
  if (process.env.PAYLOAD_MIGRATING === "true") {
    return { ok: false, reason: "migrating" };
  }

  if (!config) {
    return { ok: false, reason: "not_configured" };
  }

  if (!isNativeSquareOrder(order)) {
    return { ok: false, reason: "not_square" };
  }

  if (isSandboxOrder(order) && !config.syncSandbox) {
    return { ok: false, reason: "sandbox" };
  }

  if (order.shipstationOrderId != null && !order.shipstationSyncError) {
    return { ok: false, reason: "already_synced" };
  }

  if (!OPEN_FULFILLMENT_STATUSES.has(order.status)) {
    return { ok: false, reason: "not_open" };
  }

  const shipTo = order.shipping;
  if (!text(shipTo?.address1) || !text(shipTo?.city) || !text(shipTo?.postcode)) {
    return { ok: false, reason: "missing_ship_to" };
  }

  return { ok: true };
}

export function shipStationOrderKey(order: Order): string {
  if (order.orderKey?.trim()) {
    return order.orderKey.trim().slice(0, 50);
  }

  return `payload:${order.id}`.slice(0, 50);
}

function toCountryCode(value: string | null | undefined): string {
  const trimmed = (value ?? "").trim();
  if (!trimmed) {
    return "US";
  }

  const compact = trimmed.toUpperCase().replace(/[^A-Z]/g, "");
  if (compact === "US" || compact === "USA" || compact === "UNITEDSTATES") {
    return "US";
  }

  return trimmed.length === 2 ? trimmed.toUpperCase() : "US";
}

function personName(address: AddressLike | null | undefined, fallback: string): string {
  const name = [text(address?.firstName), text(address?.lastName)]
    .filter(Boolean)
    .join(" ");
  return name || fallback;
}

function toShipStationAddress(
  address: AddressLike | null | undefined,
  fallbackName: string,
): ShipStationAddress {
  const country = toCountryCode(address?.country);
  const company = text(address?.company);

  return {
    name: personName(address, fallbackName),
    company: company || null,
    street1: text(address?.address1) || null,
    street2: text(address?.address2) || null,
    street3: null,
    city: text(address?.city) || null,
    state: text(address?.state).toUpperCase() || null,
    postalCode: text(address?.postcode) || null,
    country,
    phone: text(address?.phone) || null,
    residential: company ? false : true,
  };
}

function toShipStationDate(value: string | null | undefined): string {
  const date = value ? new Date(value) : new Date();
  if (Number.isNaN(date.getTime())) {
    return new Date().toISOString().replace("Z", "");
  }

  return date.toISOString().replace("Z", "");
}

function parsePoundsToOunces(raw: string | null | undefined): number | null {
  if (!raw?.trim()) {
    return null;
  }

  const pounds = Number.parseFloat(raw.trim());
  if (!Number.isFinite(pounds) || pounds <= 0) {
    return null;
  }

  return Math.round(pounds * 16 * 100) / 100;
}

function itemWeight(product: unknown): ShipStationWeight | null {
  if (!isRecord(product)) {
    return null;
  }

  const ounces = parsePoundsToOunces(
    typeof product.weight === "string" ? product.weight : null,
  );
  if (ounces == null) {
    return null;
  }

  return { value: ounces, units: "ounces" };
}

function mapLineItem(
  line: NonNullable<Order["lineItems"]>[number],
  index: number,
): ShipStationOrderItem {
  const quantity = line.quantity > 0 ? line.quantity : 1;
  const unitPrice =
    line.price ??
    (line.total != null ? Number((line.total / quantity).toFixed(2)) : null);

  return {
    lineItemKey: line.id ?? `line-${index}`,
    sku: line.sku?.trim() || null,
    name: line.name,
    quantity,
    unitPrice,
    taxAmount: line.totalTax ?? null,
    weight: itemWeight(line.product),
    adjustment: false,
  };
}

export function mapOrderToShipStation(
  order: Order,
  config: ShipStationConfig,
): ShipStationCreateOrderRequest {
  const email = order.customerEmail?.trim() || text(order.billing?.email) || undefined;
  const fallbackName = email || "Customer";
  const customerNote = order.customerNote
    ? parseOrderNote(order.customerNote).text
    : null;
  const requestedShipping = order.shippingLines?.find(
    (line) => line.methodTitle?.trim(),
  )?.methodTitle;

  const paid =
    Boolean(order.datePaid) ||
    order.status === "processing" ||
    order.status === "packed";

  return {
    orderNumber: (order.orderNumber ?? order.id).slice(0, 50),
    orderKey: shipStationOrderKey(order),
    orderDate: toShipStationDate(order.dateCreated ?? order.createdAt),
    paymentDate: order.datePaid ? toShipStationDate(order.datePaid) : undefined,
    orderStatus:
      order.status === "on-hold"
        ? "on_hold"
        : paid
          ? "awaiting_shipment"
          : "awaiting_payment",
    customerUsername: email,
    customerEmail: email,
    billTo: toShipStationAddress(order.billing ?? order.shipping, fallbackName),
    shipTo: toShipStationAddress(order.shipping, fallbackName),
    items: (order.lineItems ?? []).map(mapLineItem),
    amountPaid: order.total ?? undefined,
    taxAmount: order.totalTax ?? undefined,
    shippingAmount: order.shippingTotal ?? undefined,
    customerNotes: customerNote ?? undefined,
    internalNotes: [
      order.squarePaymentId ? `Square payment ${order.squarePaymentId}` : null,
      `Payload order ${order.id}`,
    ]
      .filter(Boolean)
      .join(" · "),
    paymentMethod: order.paymentMethodTitle ?? order.paymentMethod ?? undefined,
    requestedShippingService: requestedShipping ?? undefined,
    advancedOptions: {
      storeId: config.storeId ?? undefined,
      customField1: order.id,
      source: "Total Health Supply",
    },
  };
}

export function getPopulatedProduct(value: unknown): Product | null {
  if (!isRecord(value) || typeof value.slug !== "string") {
    return null;
  }

  return value as unknown as Product;
}
