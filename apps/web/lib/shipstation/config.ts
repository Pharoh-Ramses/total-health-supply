const DEFAULT_API_BASE_URL = "https://api.shipstation.com";

export type ShipStationConfig = {
  apiKey: string;
  apiBaseUrl: string;
  storeId: string | null;
  webhookSecret: string | null;
};

function readId(value: string | undefined): string | null {
  const next = value?.trim();
  return next ? next : null;
}

export function getShipStationConfig(): ShipStationConfig | null {
  const apiKey = process.env.SHIPSTATION_API_KEY?.trim();
  if (!apiKey) {
    return null;
  }

  const apiBaseUrl = (
    process.env.SHIPSTATION_API_URL?.trim() || DEFAULT_API_BASE_URL
  ).replace(/\/$/, "");

  return {
    apiKey,
    apiBaseUrl,
    storeId: readId(process.env.SHIPSTATION_STORE_ID),
    webhookSecret: process.env.SHIPSTATION_WEBHOOK_SECRET?.trim() || null,
  };
}

export function isShipStationConfigured(): boolean {
  return getShipStationConfig() !== null;
}
