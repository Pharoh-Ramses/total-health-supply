"use server";

import { api } from "@ths/backend/api";
import type { Id } from "@ths/backend/dataModel";
import type { ConvexHttpClient } from "convex/browser";
import type { FunctionArgs } from "convex/server";

import { getShopperConvexClient } from "@/lib/convex/client";
import { readRefusal, type Refusal } from "@/lib/members/onboarding";

export type MemberResult<T> = { ok: true; value: T } | { ok: false; refusal: Refusal };

async function asShopper<T>(call: (client: ConvexHttpClient) => Promise<T>): Promise<MemberResult<T>> {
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
export async function resolveSavedProductsStore(): Promise<SavedProductsStore> {
  const result = await asShopper((client) => client.query(api.members.status, {}));
  if (!result.ok) return { kind: "browser" };
  return result.value.kind === "member"
    ? { kind: "member", saved: result.value.saved.map((row) => row.skuId) }
    : { kind: "browser" };
}

export type JoinInput = {
  signup: FunctionArgs<typeof api.members.join>["signup"];
  salespersonId: string | null;
  savedSkuIds: string[];
};

export async function joinAction(input: JoinInput): Promise<MemberResult<{ saved: number }>> {
  return asShopper(async (client) => {
    const { saved } = await client.mutation(api.members.join, {
      signup: input.signup,
      ...(input.salespersonId ? { salespersonId: input.salespersonId as Id<"salespeople"> } : {}),
      savedSkuIds: input.savedSkuIds,
    });
    return { saved };
  });
}

export async function saveProductAction(skuId: string): Promise<MemberResult<null>> {
  return asShopper((client) => client.mutation(api.members.saveProduct, { skuId: skuId as Id<"skus"> }));
}

export async function unsaveProductAction(skuId: string): Promise<MemberResult<null>> {
  return asShopper((client) => client.mutation(api.members.unsaveProduct, { skuId: skuId as Id<"skus"> }));
}

export async function requestPricesAction(): Promise<MemberResult<{ skuCount: number }>> {
  return asShopper((client) => client.mutation(api.members.requestPrices, {}));
}
