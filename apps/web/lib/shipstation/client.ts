import type { ShipStationConfig } from "./config";
import { getShipStationConfig } from "./config";
import type { ShipStationCreateOrderResponse } from "./types";

export class ShipStationApiError extends Error {
  readonly status: number;
  readonly body: string;

  constructor(status: number, body: string) {
    super(`ShipStation API ${status}: ${body.slice(0, 300)}`);
    this.name = "ShipStationApiError";
    this.status = status;
    this.body = body;
  }
}

function authorizationHeader(config: ShipStationConfig): string {
  const token = Buffer.from(`${config.apiKey}:${config.apiSecret}`).toString(
    "base64",
  );
  return `Basic ${token}`;
}

function isAllowedResourceUrl(url: URL, config: ShipStationConfig): boolean {
  let allowed: URL;
  try {
    allowed = new URL(config.apiBaseUrl);
  } catch {
    return false;
  }

  return url.protocol === "https:" && url.hostname === allowed.hostname;
}

async function parseErrorMessage(response: Response): Promise<string> {
  const raw = await response.text();
  try {
    const json = JSON.parse(raw) as {
      message?: unknown;
      Message?: unknown;
      ExceptionMessage?: unknown;
    };
    const message =
      (typeof json.ExceptionMessage === "string" && json.ExceptionMessage) ||
      (typeof json.Message === "string" && json.Message) ||
      (typeof json.message === "string" && json.message);
    return message || raw || response.statusText;
  } catch {
    return raw || response.statusText;
  }
}

async function shipStationFetch(
  pathOrUrl: string,
  init: RequestInit,
  config = getShipStationConfig(),
): Promise<Response> {
  if (!config) {
    throw new Error("ShipStation is not configured.");
  }

  const url = pathOrUrl.startsWith("http")
    ? new URL(pathOrUrl)
    : new URL(pathOrUrl.replace(/^\//, ""), `${config.apiBaseUrl}/`);

  if (pathOrUrl.startsWith("http") && !isAllowedResourceUrl(url, config)) {
    throw new ShipStationApiError(
      400,
      `Refusing to fetch non-ShipStation URL ${url.hostname}`,
    );
  }

  const headers = new Headers(init.headers);
  headers.set("Authorization", authorizationHeader(config));
  headers.set("Accept", "application/json");
  if (init.body && !headers.has("Content-Type")) {
    headers.set("Content-Type", "application/json");
  }

  const request = async () =>
    fetch(url, {
      ...init,
      headers,
      signal: init.signal ?? AbortSignal.timeout(15_000),
    });

  let response = await request();
  if (response.status === 429) {
    const retryAfter = Number.parseInt(response.headers.get("retry-after") ?? "", 10);
    const waitMs = Number.isFinite(retryAfter) ? retryAfter * 1000 : 2000;
    await new Promise((resolve) => setTimeout(resolve, Math.min(waitMs, 5000)));
    response = await request();
  }

  if (!response.ok) {
    throw new ShipStationApiError(response.status, await parseErrorMessage(response));
  }

  return response;
}

export async function createOrUpdateShipStationOrder(
  body: unknown,
): Promise<ShipStationCreateOrderResponse> {
  const response = await shipStationFetch("/orders/createorder", {
    method: "POST",
    body: JSON.stringify(body),
  });
  return (await response.json()) as ShipStationCreateOrderResponse;
}

export async function getShipStationJson<T>(resourceUrl: string): Promise<T> {
  const response = await shipStationFetch(resourceUrl, { method: "GET" });
  return (await response.json()) as T;
}

export async function subscribeShipStationWebhook(input: {
  targetUrl: string;
  event?: "SHIP_NOTIFY" | "ITEM_SHIP_NOTIFY";
  storeId?: number | null;
}): Promise<{ WebHookID?: number }> {
  const config = getShipStationConfig();
  const response = await shipStationFetch("/webhooks/subscribe", {
    method: "POST",
    body: JSON.stringify({
      target_url: input.targetUrl,
      event: input.event ?? "SHIP_NOTIFY",
      store_id: input.storeId ?? config?.storeId ?? null,
      friendly_name: "Total Health Supply",
    }),
  });
  return (await response.json()) as { WebHookID?: number };
}

export function isSafeShipStationResourceUrl(
  value: string,
  config = getShipStationConfig(),
): boolean {
  if (!config) {
    return false;
  }

  try {
    return isAllowedResourceUrl(new URL(value), config);
  } catch {
    return false;
  }
}
