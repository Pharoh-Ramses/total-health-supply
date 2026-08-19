import { timingSafeEqual } from "node:crypto";

import { applyShipStationShipment } from "./apply-shipment";
import {
  getShipStationJson,
  isSafeShipStationResourceUrl,
} from "./client";
import { getShipStationConfig } from "./config";
import type {
  ShipStationShipmentList,
  ShipStationWebhookBody,
} from "./types";

const SHIP_EVENTS = new Set(["SHIP_NOTIFY", "ITEM_SHIP_NOTIFY"]);

export function secretsMatch(left: string, right: string): boolean {
  const leftBuffer = Buffer.from(left);
  const rightBuffer = Buffer.from(right);
  if (leftBuffer.length !== rightBuffer.length) {
    return false;
  }

  return timingSafeEqual(leftBuffer, rightBuffer);
}

export function webhookSecretMatches(
  provided: string | null,
  expected: string | null,
): boolean {
  if (!expected) {
    return false;
  }

  if (!provided) {
    return false;
  }

  return secretsMatch(provided, expected);
}

export function parseShipStationWebhookBody(
  value: unknown,
): ShipStationWebhookBody | null {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    return null;
  }

  const record = value as Record<string, unknown>;
  const resourceUrl =
    typeof record.resource_url === "string" ? record.resource_url.trim() : "";
  const resourceType =
    typeof record.resource_type === "string" ? record.resource_type.trim() : "";

  if (!resourceUrl || !resourceType) {
    return null;
  }

  return { resource_url: resourceUrl, resource_type: resourceType };
}

export async function processShipStationWebhook(
  body: ShipStationWebhookBody,
  payload: Parameters<typeof applyShipStationShipment>[0],
): Promise<{ ignored: boolean; applied: number }> {
  if (!SHIP_EVENTS.has(body.resource_type)) {
    return { ignored: true, applied: 0 };
  }

  const config = getShipStationConfig();
  if (!config || !isSafeShipStationResourceUrl(body.resource_url, config)) {
    throw new Error("ShipStation resource URL is not allowed.");
  }

  const allShipments: ShipStationShipmentList["shipments"] = [];
  const baseUrl = new URL(body.resource_url);
  let currentPage = 1;
  let totalPages = 1;

  do {
    baseUrl.searchParams.set("page", String(currentPage));
    const list = await getShipStationJson<ShipStationShipmentList>(baseUrl.toString());
    allShipments.push(...(list.shipments ?? []));
    
    if (typeof list.pages === "number" && list.pages > 0) {
      totalPages = list.pages;
    }
    currentPage += 1;
  } while (currentPage <= totalPages);

  let applied = 0;
  for (const shipment of allShipments) {
    const result = await applyShipStationShipment(payload, shipment);
    if (result) {
      applied += 1;
    }
  }

  return { ignored: false, applied };
}
