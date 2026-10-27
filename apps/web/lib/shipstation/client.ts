import type { ShipStationConfig } from "./config";
import { getShipStationConfig } from "./config";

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
      errors?: Array<{ message?: unknown }>;
    };
    const nested = json.errors?.find(
      (error) => typeof error.message === "string" && error.message,
    );
    if (nested && typeof nested.message === "string") {
      return nested.message;
    }
    if (typeof json.message === "string" && json.message) {
      return json.message;
    }
    return raw || response.statusText;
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
  headers.set("API-Key", config.apiKey);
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

export async function getShipStationJson<T>(resourceUrl: string): Promise<T> {
  const response = await shipStationFetch(resourceUrl, { method: "GET" });
  return (await response.json()) as T;
}

function webhookStoreId(storeId: string | null | undefined): number | undefined {
  if (!storeId || !/^\d+$/.test(storeId)) {
    return undefined;
  }
  const parsed = Number.parseInt(storeId, 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : undefined;
}

export async function subscribeShipStationWebhook(input: {
  targetUrl: string;
  event: "label_created_v2" | "fulfillment_shipped_v2";
  name: string;
  storeId?: string | null;
}): Promise<{ webhook_id?: string | number }> {
  const storeId = webhookStoreId(input.storeId);
  const response = await shipStationFetch("/v2/environment/webhooks", {
    method: "POST",
    body: JSON.stringify({
      name: input.name,
      event: input.event,
      url: input.targetUrl,
      ...(storeId !== undefined ? { store_id: storeId } : {}),
    }),
  });
  return (await response.json()) as { webhook_id?: string | number };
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
