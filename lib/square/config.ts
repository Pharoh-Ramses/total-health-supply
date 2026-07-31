export type SquareRuntimeEnvironment = "sandbox" | "live";

export type SquarePublicConfig = {
  applicationId: string;
  locationId: string;
  environment: SquareRuntimeEnvironment;
  webPaymentsSdkUrl: string;
};

export type SquareServerConfig = SquarePublicConfig & {
  accessToken: string;
};

const WEB_PAYMENTS_SDK_URLS: Record<SquareRuntimeEnvironment, string> = {
  sandbox: "https://sandbox.web.squarecdn.com/v1/square.js",
  live: "https://web.squarecdn.com/v1/square.js",
};

function readEnvironment(): SquareRuntimeEnvironment {
  const value = process.env.SQUARE_ENVIRONMENT?.trim().toLowerCase();
  // "live" selects Square's non-sandbox API; default remains sandbox for the POC.
  return value === "live" ? "live" : "sandbox";
}

export function getSquarePublicConfig(): SquarePublicConfig | null {
  const applicationId = process.env.NEXT_PUBLIC_SQUARE_APPLICATION_ID?.trim();
  const locationId = process.env.NEXT_PUBLIC_SQUARE_LOCATION_ID?.trim();

  if (!applicationId || !locationId) {
    return null;
  }

  const environment = readEnvironment();

  return {
    applicationId,
    locationId,
    environment,
    webPaymentsSdkUrl: WEB_PAYMENTS_SDK_URLS[environment],
  };
}

export function getSquareServerConfig(): SquareServerConfig | null {
  const publicConfig = getSquarePublicConfig();
  const accessToken = process.env.SQUARE_ACCESS_TOKEN?.trim();

  if (!publicConfig || !accessToken) {
    return null;
  }

  return {
    ...publicConfig,
    accessToken,
  };
}

export function isSquareConfigured(): boolean {
  return getSquareServerConfig() !== null;
}
