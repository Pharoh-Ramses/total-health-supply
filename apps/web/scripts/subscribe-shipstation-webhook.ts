/**
 * Subscribe this site to ShipStation SHIP_NOTIFY webhooks.
 * Run: npx tsx scripts/subscribe-shipstation-webhook.ts
 */
import { config as loadEnv } from "dotenv";

import { getShipStationConfig } from "../lib/shipstation/config";
import { subscribeShipStationWebhook } from "../lib/shipstation/client";

loadEnv({ path: ".env.local", quiet: true });
loadEnv({ path: ".env", quiet: true });

async function main(): Promise<void> {
  const config = getShipStationConfig();
  if (!config) {
    throw new Error("Set SHIPSTATION_API_KEY and SHIPSTATION_API_SECRET.");
  }

  if (!config.webhookSecret) {
    throw new Error("Set SHIPSTATION_WEBHOOK_SECRET (query token on the webhook URL).");
  }

  const site = (
    process.env.NEXT_PUBLIC_SITE_URL?.trim() ||
    process.env.PAYLOAD_PUBLIC_SERVER_URL?.trim() ||
    ""
  ).replace(/\/$/, "");

  if (!site.startsWith("https://")) {
    throw new Error("Set NEXT_PUBLIC_SITE_URL to the public https origin.");
  }

  const targetUrl = `${site}/api/shipstation/webhook?secret=${encodeURIComponent(config.webhookSecret)}`;
  if (targetUrl.length > 200) {
    throw new Error(
      `Webhook URL is ${targetUrl.length} characters; ShipStation allows 200. Use a shorter secret.`,
    );
  }

  const result = await subscribeShipStationWebhook({
    targetUrl,
    event: "SHIP_NOTIFY",
    storeId: config.storeId,
  });

  console.log("[shipstation] Subscribed SHIP_NOTIFY webhook", {
    targetUrl: `${site}/api/shipstation/webhook?secret=***`,
    webHookId: result.WebHookID ?? null,
  });
}

main().catch((error) => {
  console.error("[shipstation] subscribe failed", error);
  process.exit(1);
});
