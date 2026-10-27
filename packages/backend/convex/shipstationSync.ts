"use node";

import { v } from "convex/values";

import { internal } from "./_generated/api";
import { internalAction } from "./_generated/server";

const DEFAULT_SHIPSTATION_API_URL = "https://api.shipstation.com";

export type ShipStationPushLine = {
  sku: string;
  title: string;
  quantity: number;
  wholesaleUnitPrice: number;
  sellUnitPrice?: number;
  procureQty?: number;
  weightOz?: number;
};

export type ShipStationPushInput = {
  externalOrderId: string;
  orderDate: string;
  shipToName: string;
  shipToAddress1: string;
  shipToAddress2?: string;
  shipToCity: string;
  shipToState: string;
  shipToPostcode: string;
  shipToCountry: string;
  lines: ShipStationPushLine[];
};

export type ShipStationAddressPayload = {
  name: string;
  address_line1: string;
  address_line2?: string;
  city_locality: string;
  state_province: string;
  postal_code: string;
  country_code: string;
  address_residential_indicator: "unknown";
};

export type ShipStationShipmentPayload = {
  external_shipment_id: string;
  shipment_number: string;
  external_order_id: string;
  validate_address: "no_validation";
  ship_to: ShipStationAddressPayload;
  warehouse_id?: string;
  store_id?: string;
  internal_notes?: string;
  items: Array<{
    external_order_item_id: string;
    sku: string;
    name: string;
    quantity: number;
    unit_price: number;
  }>;
  packages: Array<{
    weight: {
      value: number;
      unit: "ounce";
    };
  }>;
};

export type ShipStationCreateShipmentsBody = {
  shipments: ShipStationShipmentPayload[];
};

export function readShipStationId(value: string | undefined): string | null {
  const next = value?.trim();
  return next ? next : null;
}

export function shipStationCreateShipmentsUrl(apiUrl: string | undefined): string {
  const base = (apiUrl?.trim() || DEFAULT_SHIPSTATION_API_URL).replace(/\/+$/, "");
  return `${base}/v2/shipments`;
}

function shipStationAddress(input: {
  name: string;
  addressLine1: string;
  addressLine2?: string;
  city: string;
  state: string;
  postalCode: string;
  country: string;
}): ShipStationAddressPayload {
  const addressLine2 = input.addressLine2?.trim();
  const address: ShipStationAddressPayload = {
    name: input.name,
    address_line1: input.addressLine1,
    city_locality: input.city,
    state_province: input.state,
    postal_code: input.postalCode,
    country_code: input.country.trim() || "US",
    address_residential_indicator: "unknown",
  };
  if (addressLine2) {
    address.address_line2 = addressLine2;
  }
  return address;
}

export function procureNotes(lines: ShipStationPushLine[]): string | undefined {
  const pending = lines.filter((line) => (line.procureQty ?? 0) > 0);
  if (pending.length === 0) {
    return undefined;
  }

  return `Procure: ${pending
    .map((line) => `${line.sku} x${line.procureQty ?? 0}`)
    .join(", ")}`;
}

export function packageWeightOunces(lines: ShipStationPushLine[]): number {
  let total = 0;
  for (const line of lines) {
    const each = line.weightOz;
    if (each != null && Number.isFinite(each) && each > 0) {
      total += each * line.quantity;
    }
  }
  if (total <= 0) {
    return 1;
  }
  return Math.round(total * 100) / 100;
}

export function buildShipStationShipmentBody(
  order: ShipStationPushInput,
  options?: { storeId?: string | null; warehouseId?: string | null },
): ShipStationCreateShipmentsBody {
  const notes = procureNotes(order.lines);
  const warehouseId = options?.warehouseId?.trim();
  const storeId = options?.storeId?.trim();
  const shipment: ShipStationShipmentPayload = {
    external_shipment_id: order.externalOrderId,
    shipment_number: order.externalOrderId,
    external_order_id: order.externalOrderId,
    validate_address: "no_validation",
    ship_to: shipStationAddress({
      name: order.shipToName,
      addressLine1: order.shipToAddress1,
      addressLine2: order.shipToAddress2,
      city: order.shipToCity,
      state: order.shipToState,
      postalCode: order.shipToPostcode,
      country: order.shipToCountry,
    }),
    items: order.lines.map((line, index) => ({
      external_order_item_id: `${index + 1}:${line.sku}`,
      sku: line.sku,
      name: line.title,
      quantity: line.quantity,
      unit_price: line.sellUnitPrice ?? line.wholesaleUnitPrice,
    })),
    packages: [
      {
        weight: {
          value: packageWeightOunces(order.lines),
          unit: "ounce",
        },
      },
    ],
  };
  if (warehouseId) {
    shipment.warehouse_id = warehouseId;
  }
  if (storeId) {
    shipment.store_id = storeId;
  }
  if (notes) {
    shipment.internal_notes = notes;
  }
  return { shipments: [shipment] };
}

function shipStationApiKey(): string | null {
  return process.env.SHIPSTATION_API_KEY?.trim() || null;
}

function shipmentErrorMessage(errors: unknown): string | null {
  if (errors == null) {
    return null;
  }
  if (typeof errors === "string" && errors.trim()) {
    return errors.trim();
  }
  if (Array.isArray(errors)) {
    const messages = errors
      .map((item) => {
        if (typeof item === "string" && item.trim()) {
          return item.trim();
        }
        if (
          item &&
          typeof item === "object" &&
          "message" in item &&
          typeof item.message === "string" &&
          item.message.trim()
        ) {
          return item.message.trim();
        }
        return null;
      })
      .filter((message): message is string => message != null);
    if (messages.length > 0) {
      return messages.join("; ");
    }
  }
  return JSON.stringify(errors).slice(0, 300);
}

async function postShipStationShipment(
  payload: ShipStationCreateShipmentsBody,
  apiKey: string,
): Promise<string> {
  const response = await fetch(shipStationCreateShipmentsUrl(process.env.SHIPSTATION_API_URL), {
    method: "POST",
    headers: {
      "API-Key": apiKey,
      Accept: "application/json",
      "Content-Type": "application/json",
    },
    body: JSON.stringify(payload),
    signal: AbortSignal.timeout(15_000),
  });

  const text = await response.text();
  if (!response.ok) {
    throw new Error(`ShipStation API ${response.status}: ${text.slice(0, 300)}`);
  }

  let json: {
    has_errors?: unknown;
    shipments?: Array<{ shipment_id?: unknown; errors?: unknown }>;
  };
  try {
    json = JSON.parse(text) as typeof json;
  } catch {
    throw new Error("ShipStation create shipments response was not JSON.");
  }

  const created = json.shipments?.[0];
  const errorMessage = shipmentErrorMessage(created?.errors);
  if (json.has_errors === true || errorMessage) {
    throw new Error(
      errorMessage
        ? `ShipStation create shipments failed: ${errorMessage}`
        : "ShipStation create shipments reported errors.",
    );
  }

  const shipmentId = created?.shipment_id;
  if (typeof shipmentId !== "string" || !shipmentId.trim()) {
    throw new Error("ShipStation create shipments response did not include shipment_id.");
  }
  return shipmentId.trim();
}

export const push = internalAction({
  args: { orderId: v.id("fulfillmentOrders") },
  returns: v.null(),
  handler: async (ctx, args) => {
    const order = await ctx.runQuery(internal.shipstationSyncMutations.loadForPush, {
      orderId: args.orderId,
    });
    if (!order) {
      return null;
    }

    const apiKey = shipStationApiKey();
    if (!apiKey) {
      await ctx.runMutation(internal.shipstationSyncMutations.setSyncStatus, {
        orderId: args.orderId,
        shipstationSync: "failed",
      });
      return null;
    }

    try {
      const warehouseId = readShipStationId(process.env.SHIPSTATION_WAREHOUSE_ID);
      if (!warehouseId) {
        throw new Error(
          "Set SHIPSTATION_WAREHOUSE_ID to the ShipStation v2 warehouse id.",
        );
      }
      const shipstationOrderId = await postShipStationShipment(
        buildShipStationShipmentBody(
          {
            externalOrderId: order.externalOrderId,
            orderDate: new Date(order.createdAt).toISOString(),
            shipToName: order.shipToName,
            shipToAddress1: order.shipToAddress1,
            shipToAddress2: order.shipToAddress2,
            shipToCity: order.shipToCity,
            shipToState: order.shipToState,
            shipToPostcode: order.shipToPostcode,
            shipToCountry: order.shipToCountry,
            lines: order.lines,
          },
          {
            storeId: readShipStationId(process.env.SHIPSTATION_STORE_ID),
            warehouseId,
          },
        ),
        apiKey,
      );
      await ctx.runMutation(internal.shipstationSyncMutations.setSyncStatus, {
        orderId: args.orderId,
        shipstationSync: "synced",
        shipstationOrderId,
      });
    } catch (error) {
      console.error("[shipstation] push failed", error);
      await ctx.runMutation(internal.shipstationSyncMutations.setSyncStatus, {
        orderId: args.orderId,
        shipstationSync: "failed",
      });
    }

    return null;
  },
});
