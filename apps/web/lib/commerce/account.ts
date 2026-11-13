import { cache } from "react";
import { api } from "@ths/backend/api";
import type { FunctionReturnType } from "convex/server";
import { getShopperConvexClient } from "@/lib/convex/client";
import { getCustomerSession } from "./customer-session";
export type AccountPortal = FunctionReturnType<typeof api.account.portal>;
export type AccountOrder = NonNullable<
  FunctionReturnType<typeof api.account.order>
>;
export type AccountCatalog = FunctionReturnType<typeof api.account.catalog>;
export const getAccountPortal = cache(async (): Promise<AccountPortal> => {
  await getCustomerSession();
  const client = await getShopperConvexClient();
  return client
    ? client.query(api.account.portal, {})
    : { kind: "signed_out_of_shop" };
});
export async function accountClient() {
  const client = await getShopperConvexClient();
  if (!client) throw new Error("Sign in to manage your account.");
  return client;
}
export async function getAccountOrder(id: string) {
  const client = await accountClient();
  if (!/^[a-z0-9]{20,40}$/.test(id)) return null;
  return client.query(api.account.order, {
    orderId: id as AccountOrder["_id"],
  });
}
