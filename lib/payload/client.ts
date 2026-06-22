import configPromise from "@payload-config";
import { getPayload, type Payload } from "payload";

let payloadClientPromise: Promise<Payload> | null = null;

export async function getPayloadClient() {
  payloadClientPromise ??= getPayload({ config: configPromise });
  return payloadClientPromise;
}
