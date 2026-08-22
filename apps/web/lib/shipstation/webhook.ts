import { timingSafeEqual } from "node:crypto";

import type { ShipStationWebhookBody } from "./types";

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
