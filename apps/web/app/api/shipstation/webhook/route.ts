import { NextResponse, type NextRequest } from "next/server";
import { api } from "@ths/backend/api";

import { requireConvexHttpClient } from "@/lib/convex/client";
import { mergeShipments, type StorefrontShipment } from "@/lib/shipstation/apply-shipment";
import {
  getShipStationJson,
  isSafeShipStationResourceUrl,
} from "@/lib/shipstation/client";
import { getShipStationConfig } from "@/lib/shipstation/config";
import { readTrackingRecords } from "@/lib/shipstation/normalize";
import {
  FULFILLMENT_SHIPPED_EVENT,
  LABEL_CREATED_EVENT,
  type ShipStationTrackingRecord,
} from "@/lib/shipstation/types";
import {
  parseShipStationWebhookBody,
  webhookSecretMatches,
} from "@/lib/shipstation/webhook";

export const runtime = "nodejs";

const TRACKING_EVENTS = new Set([LABEL_CREATED_EVENT, FULFILLMENT_SHIPPED_EVENT]);

type PersistShipment = {
  shipstationShipmentId?: string;
  orderKey?: string;
  orderNumber?: string;
  carrierCode?: string;
  trackingNumber?: string;
  shipDate?: string;
  voided: boolean;
};

function readSecret(request: NextRequest): string | null {
  const fromQuery = request.nextUrl.searchParams.get("secret")?.trim();
  if (fromQuery) {
    return fromQuery;
  }

  const header = request.headers.get("x-shipstation-secret")?.trim();
  return header || null;
}

function configuredWebhookSecret(): string | null {
  return process.env.SHIPSTATION_WEBHOOK_SECRET?.trim() || null;
}

function unauthorized(): NextResponse {
  return NextResponse.json({ error: "Unauthorized." }, { status: 401 });
}

function trimmed(value: string | null | undefined): string | undefined {
  const next = value?.trim();
  return next ? next : undefined;
}

function persistShipments(shipments: ShipStationTrackingRecord[]): PersistShipment[] {
  const rows: PersistShipment[] = [];
  const groups = new Map<
    string,
    {
      orderKey?: string;
      orderNumber?: string;
      shipments: ShipStationTrackingRecord[];
    }
  >();

  for (const shipment of shipments) {
    const orderKey = trimmed(shipment.orderKey);
    const orderNumber = trimmed(shipment.orderNumber);
    if (shipment.voided) {
      rows.push({
        shipstationShipmentId: trimmed(shipment.shipstationShipmentId),
        orderKey,
        orderNumber,
        carrierCode: trimmed(shipment.carrierCode),
        trackingNumber: trimmed(shipment.trackingNumber),
        shipDate: trimmed(shipment.shipDate) ?? trimmed(shipment.createDate),
        voided: true,
      });
      continue;
    }

    const groupId = orderKey ?? orderNumber ?? "";
    const group = groups.get(groupId) ?? {
      orderKey,
      orderNumber,
      shipments: [],
    };
    if (!group.orderKey && orderKey) {
      group.orderKey = orderKey;
    }
    if (!group.orderNumber && orderNumber) {
      group.orderNumber = orderNumber;
    }
    group.shipments.push(shipment);
    groups.set(groupId, group);
  }

  for (const group of groups.values()) {
    let merged: StorefrontShipment[] = [];
    for (const shipment of group.shipments) {
      merged = mergeShipments(merged, shipment);
    }
    for (const row of merged) {
      rows.push({
        shipstationShipmentId: trimmed(row.shipstationShipmentId),
        orderKey: group.orderKey,
        orderNumber: group.orderNumber,
        carrierCode: row.carrier,
        trackingNumber: row.trackingNumber,
        shipDate: row.shippedAt,
        voided: false,
      });
    }
  }

  return rows;
}

function mutationShipment(row: PersistShipment) {
  return {
    ...(row.shipstationShipmentId !== undefined
      ? { shipstationShipmentId: row.shipstationShipmentId }
      : {}),
    ...(row.orderKey ? { orderKey: row.orderKey } : {}),
    ...(row.orderNumber ? { orderNumber: row.orderNumber } : {}),
    ...(row.carrierCode ? { carrierCode: row.carrierCode } : {}),
    ...(row.trackingNumber ? { trackingNumber: row.trackingNumber } : {}),
    ...(row.shipDate ? { shipDate: row.shipDate } : {}),
    voided: row.voided,
  };
}

export async function GET(request: NextRequest) {
  const webhookSecret = configuredWebhookSecret();
  if (!webhookSecret) {
    return NextResponse.json(
      { error: "ShipStation webhook is not configured." },
      { status: 503 },
    );
  }

  if (!webhookSecretMatches(readSecret(request), webhookSecret)) {
    return unauthorized();
  }

  return NextResponse.json({ ok: true });
}

export async function POST(request: NextRequest) {
  const webhookSecret = configuredWebhookSecret();
  if (!webhookSecret) {
    return NextResponse.json(
      { error: "ShipStation webhook is not configured." },
      { status: 503 },
    );
  }

  if (!webhookSecretMatches(readSecret(request), webhookSecret)) {
    return unauthorized();
  }

  let raw: unknown = null;
  try {
    const contentType = request.headers.get("content-type") ?? "";
    if (contentType.includes("application/json")) {
      raw = await request.json();
    } else {
      const text = (await request.text()).trim();
      raw = text ? JSON.parse(text) : null;
    }
  } catch {
    return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
  }

  if (
    raw == null ||
    (typeof raw === "object" &&
      raw !== null &&
      Object.keys(raw as object).length === 0)
  ) {
    return NextResponse.json({ ok: true, ignored: true });
  }

  const body = parseShipStationWebhookBody(raw);
  if (!body) {
    return NextResponse.json({ error: "Invalid webhook payload." }, { status: 400 });
  }

  if (!TRACKING_EVENTS.has(body.resource_type)) {
    console.info("[shipstation] webhook ignored", body.resource_type);
    return NextResponse.json({ ok: true, ignored: true });
  }

  const config = getShipStationConfig();
  if (!config) {
    console.info("[shipstation] tracking webhook acked without API credentials");
    return NextResponse.json({ ok: true, ignored: true });
  }

  if (!isSafeShipStationResourceUrl(body.resource_url, config)) {
    return NextResponse.json(
      { error: "Unsafe ShipStation resource URL." },
      { status: 400 },
    );
  }

  let payload: unknown;
  try {
    payload = await getShipStationJson<unknown>(body.resource_url);
  } catch (error) {
    if (error instanceof Error && error.message.includes("not configured")) {
      return NextResponse.json({ ok: true, ignored: true });
    }
    console.error("[shipstation] shipment fetch failed", error);
    return NextResponse.json(
      { error: "ShipStation shipment fetch failed." },
      { status: 500 },
    );
  }

  const shipments = readTrackingRecords(payload);
  if (!shipments) {
    return NextResponse.json(
      { error: "ShipStation shipment list was not recognized." },
      { status: 500 },
    );
  }

  const rows = persistShipments(shipments);
  if (rows.length === 0) {
    return NextResponse.json({ ok: true, applied: 0, shipped: 0 });
  }

  try {
    const client = requireConvexHttpClient();
    const result = await client.mutation(api.shipstationSyncMutations.recordShipments, {
      shipments: rows.map(mutationShipment),
    });
    return NextResponse.json({
      ok: true,
      applied: result.applied,
      shipped: result.shipped,
    });
  } catch (error) {
    console.error("[shipstation] failed to record shipments", error);
    return NextResponse.json(
      { error: "Failed to record shipments." },
      { status: 500 },
    );
  }
}
