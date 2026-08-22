import { NextResponse, type NextRequest } from "next/server";

import { getShipStationConfig } from "@/lib/shipstation/config";
import {
  parseShipStationWebhookBody,
  webhookSecretMatches,
} from "@/lib/shipstation/webhook";

export const runtime = "nodejs";

function readSecret(request: NextRequest): string | null {
  const fromQuery = request.nextUrl.searchParams.get("secret")?.trim();
  if (fromQuery) {
    return fromQuery;
  }

  const header = request.headers.get("x-shipstation-secret")?.trim();
  return header || null;
}

function unauthorized(): NextResponse {
  return NextResponse.json({ error: "Unauthorized." }, { status: 401 });
}

export async function GET(request: NextRequest) {
  const config = getShipStationConfig();
  if (!config?.webhookSecret) {
    return NextResponse.json(
      { error: "ShipStation webhook is not configured." },
      { status: 503 },
    );
  }

  if (!webhookSecretMatches(readSecret(request), config.webhookSecret)) {
    return unauthorized();
  }

  return NextResponse.json({ ok: true });
}

export async function POST(request: NextRequest) {
  const config = getShipStationConfig();
  if (!config?.webhookSecret) {
    return NextResponse.json(
      { error: "ShipStation webhook is not configured." },
      { status: 503 },
    );
  }

  if (!webhookSecretMatches(readSecret(request), config.webhookSecret)) {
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

  // Fulfillment tracking now lives in the WMS. Acknowledge the webhook so
  // ShipStation does not retry while that cutover finishes.
  console.info("[shipstation] webhook received", body.resource_type);
  return NextResponse.json({ ok: true, ignored: true });
}
