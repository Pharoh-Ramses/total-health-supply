import { auth } from "@clerk/nextjs/server";
import { ConvexHttpClient } from "convex/browser";

export function getConvexHttpClient() {
  const url = process.env.NEXT_PUBLIC_CONVEX_URL?.trim().replace(/\/+$/, "");
  if (!url) return null;
  return new ConvexHttpClient(url);
}

/** A client that calls Convex as the signed-in shopper, or null when no one is signed in. */
export async function getShopperConvexClient() {
  const client = getConvexHttpClient();
  if (!client) return null;
  const token = await (await auth()).getToken({ template: "convex" });
  if (!token) return null;
  client.setAuth(token);
  return client;
}
