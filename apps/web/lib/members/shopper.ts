import { api } from "@ths/backend/api";
import type { Id } from "@ths/backend/dataModel";
import type { ConvexHttpClient } from "convex/browser";

import { getShopperConvexClient } from "@/lib/convex/client";
import { readRefusal, type Refusal } from "@/lib/members/onboarding";

export type MemberResult<T> = { ok: true; value: T } | { ok: false; refusal: Refusal };

/** Calls Convex as the signed-in shopper and turns a backend refusal into a value. */
export async function asShopper<T>(call: (client: ConvexHttpClient) => Promise<T>): Promise<MemberResult<T>> {
  const client = await getShopperConvexClient();
  if (!client) return { ok: false, refusal: { code: "signed_out", message: "Sign in to continue." } };
  try {
    return { ok: true, value: await call(client) };
  } catch (error) {
    const refusal = readRefusal(error);
    if (refusal) return { ok: false, refusal };
    console.error("[members] call failed", error);
    return { ok: false, refusal: { code: "unavailable", message: "We could not reach the server. Try again." } };
  }
}

export type SavedProductsStore = { kind: "browser" } | { kind: "member"; saved: string[] };

/** Which store a shopper's saves belong in. Anyone without a client saves in the browser. */
export async function readSavedProductsStore(): Promise<SavedProductsStore> {
  const result = await asShopper((client) => client.query(api.members.status, {}));
  if (!result.ok) return { kind: "browser" };
  return result.value.kind === "member"
    ? { kind: "member", saved: result.value.saved.map((row) => row.skuId) }
    : { kind: "browser" };
}

export async function setProductSaved(skuId: string, saved: boolean): Promise<MemberResult<null>> {
  const id = skuId as Id<"skus">;
  return asShopper((client) =>
    saved
      ? client.mutation(api.members.saveProduct, { skuId: id })
      : client.mutation(api.members.unsaveProduct, { skuId: id }),
  );
}
