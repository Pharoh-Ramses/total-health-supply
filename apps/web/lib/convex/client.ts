import { ConvexHttpClient } from "convex/browser";

export function getConvexHttpClient() {
  const url = process.env.NEXT_PUBLIC_CONVEX_URL?.trim().replace(/\/+$/, "");
  if (!url) return null;
  return new ConvexHttpClient(url);
}

export function requireConvexHttpClient() {
  const client = getConvexHttpClient();
  if (!client) {
    throw new Error("NEXT_PUBLIC_CONVEX_URL is not configured.");
  }
  return client;
}
