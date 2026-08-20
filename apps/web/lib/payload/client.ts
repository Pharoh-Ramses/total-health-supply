import configPromise from "@payload-config";
import { getPayload, type Payload } from "payload";

let payloadClientPromise: Promise<Payload> | null = null;

export async function getPayloadClient() {
  if (!process.env.DATABASE_URL?.trim()) {
    throw new Error(
      "DATABASE_URL is not set. Add the Neon Postgres connection string in the Vercel project Environment Variables, then redeploy.",
    );
  }

  payloadClientPromise ??= getPayload({ config: configPromise }).catch(
    (error: unknown) => {
      // Allow a later request to retry after env/DB recovery (e.g. cold start).
      payloadClientPromise = null;
      throw error;
    },
  );
  return payloadClientPromise;
}
