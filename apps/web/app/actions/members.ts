"use server";

import { api } from "@ths/backend/api";
import type { Id } from "@ths/backend/dataModel";
import type { FunctionArgs } from "convex/server";

import { asShopper, type MemberResult } from "@/lib/members/shopper";

export type JoinInput = {
  signup: FunctionArgs<typeof api.members.join>["signup"];
  salespersonId: string | null;
  savedSkuIds: string[];
  resubmit?: boolean;
};

export async function joinAction(input: JoinInput): Promise<MemberResult<{ saved: number }>> {
  return asShopper(async (client) => {
    const { saved } = await client.mutation(api.members.join, {
      signup: input.signup,
      ...(input.salespersonId ? { salespersonId: input.salespersonId as Id<"salespeople"> } : {}),
      savedSkuIds: input.savedSkuIds,
      ...(input.resubmit !== undefined ? { resubmit: input.resubmit } : {}),
    });
    return { saved };
  });
}

export async function requestPricesAction(): Promise<MemberResult<{ skuCount: number }>> {
  return asShopper((client) => client.mutation(api.members.requestPrices, {}));
}
