const DEFAULT_API_BASE_URL = "https://ssapi.shipstation.com";

export type ShipStationConfig = {
  apiKey: string;
  apiSecret: string;
  apiBaseUrl: string;
  storeId: number | null;
  webhookSecret: string | null;
  syncSandbox: boolean;
};

function readInteger(value: string | undefined): number | null {
  if (!value?.trim()) {
    return null;
  }

  const parsed = Number.parseInt(value.trim(), 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : null;
}

export function getShipStationConfig(): ShipStationConfig | null {
  const apiKey = process.env.SHIPSTATION_API_KEY?.trim();
  const apiSecret = process.env.SHIPSTATION_API_SECRET?.trim();

  if (!apiKey || !apiSecret) {
    return null;
  }

  const apiBaseUrl = (
    process.env.SHIPSTATION_API_URL?.trim() || DEFAULT_API_BASE_URL
  ).replace(/\/$/, "");

  return {
    apiKey,
    apiSecret,
    apiBaseUrl,
    storeId: readInteger(process.env.SHIPSTATION_STORE_ID),
    webhookSecret: process.env.SHIPSTATION_WEBHOOK_SECRET?.trim() || null,
    syncSandbox: process.env.SHIPSTATION_SYNC_SANDBOX === "true",
  };
}

export function isShipStationConfigured(): boolean {
  return getShipStationConfig() !== null;
}
