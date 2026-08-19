import { SquareClient } from "square";

import { getSquareServerConfig } from "./config";

let squareClient: SquareClient | null = null;
let squareClientKey: string | null = null;

export function getSquareClient(): SquareClient {
  const config = getSquareServerConfig();

  if (!config) {
    throw new Error(
      "Square is not configured. Set NEXT_PUBLIC_SQUARE_APPLICATION_ID, NEXT_PUBLIC_SQUARE_LOCATION_ID, and SQUARE_ACCESS_TOKEN.",
    );
  }

  const environmentUrl =
    config.environment === "live"
      ? "https://connect.squareup.com"
      : "https://connect.squareupsandbox.com";
  const clientKey = `${config.accessToken}:${environmentUrl}`;

  if (!squareClient || squareClientKey !== clientKey) {
    squareClient = new SquareClient({
      token: config.accessToken,
      environment: environmentUrl,
    });
    squareClientKey = clientKey;
  }

  return squareClient;
}
