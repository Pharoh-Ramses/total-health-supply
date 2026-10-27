/**
 * Subscribe this site to ShipStation v2 label and fulfillment webhooks.
 * Run: npx tsx scripts/subscribe-shipstation-webhook.ts
 */
import { config as loadEnv } from "dotenv";

import { getShipStationConfig } from "../lib/shipstation/config";
import { subscribeShipStationWebhook } from "../lib/shipstation/client";

loadEnv({ path: ".env.local", quiet: true });
loadEnv({ path: ".env", quiet: true });

const EVENTS = [
  {
    event: "label_created_v2",
    name: "Total Health Supply labels",
  },
  {
    event: "fulfillment_shipped_v2",
    name: "Total Health Supply fulfillments",
  },
] as const;

async function main(): Promise<void> {
  const config = getShipStationConfig();
  if (!config) {
    throw new Error("Set SHIPSTATION_API_KEY.");
  }

  if (!config.webhookSecret) {
    throw new Error("Set SHIPSTATION_WEBHOOK_SECRET (query token on the webhook URL).");
  }

  const site = (process.env.NEXT_PUBLIC_SITE_URL?.trim() || "").replace(
    /\/$/,
    "",
  );

  if (!site.startsWith("https://")) {
    throw new Error("Set NEXT_PUBLIC_SITE_URL to the public https origin.");
  }

  const targetUrl = `${site}/api/shipstation/webhook?secret=${encodeURIComponent(config.webhookSecret)}`;
  if (targetUrl.length > 200) {
    throw new Error(
      `Webhook URL is ${targetUrl.length} characters; ShipStation allows 200. Use a shorter secret.`,
    );
  }

  for (const subscription of EVENTS) {
    const result = await subscribeShipStationWebhook({
      targetUrl,
      event: subscription.event,
      name: subscription.name,
      storeId: config.storeId,
    });
    console.log("[shipstation] Subscribed webhook", {
      event: subscription.event,
      targetUrl: `${site}/api/shipstation/webhook?secret=***`,
      webhookId: result.webhook_id ?? null,
    });
  }
}

main().catch((error) => {
  console.error("[shipstation] subscribe failed", error);
  process.exit(1);
});
