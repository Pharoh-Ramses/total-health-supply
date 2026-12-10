"use server";

import { api } from "@ths/backend/api";
import type { Id } from "@ths/backend/dataModel";
import type { FunctionArgs, FunctionReturnType } from "convex/server";
import { refresh } from "next/cache";

import { asShopper, type MemberResult } from "@/lib/members/shopper";
import {
  SIGNUP_RX_FIELDS,
  withRxField,
  type RxRenewInput,
  type RxRequestInput,
  type SignupRx,
} from "@/lib/members/prescription";

export type JoinInput = {
  signup: FunctionArgs<typeof api.members.join>["signup"];
  salespersonId: string | null;
  savedSkuIds: string[];
  resubmit?: boolean;
  rx?: SignupRx;
  resume?: string[];
};

export async function joinAction(input: JoinInput): Promise<MemberResult<{ saved: number; rxStates: string[] }>> {
  const result = await asShopper(async (client) => {
    const { saved, rxStates } = await client.mutation(api.members.join, {
      signup: input.signup,
      ...(input.salespersonId ? { salespersonId: input.salespersonId as Id<"salespeople"> } : {}),
      savedSkuIds: input.savedSkuIds,
      ...(input.resubmit !== undefined ? { resubmit: input.resubmit } : {}),
      ...(input.rx ? { rx: input.rx } : {}),
      ...(input.resume && input.resume.length > 0 ? { resume: input.resume } : {}),
    });
    return { saved, rxStates };
  });
  return result.ok ? result : { ok: false, refusal: withRxField(result.refusal, SIGNUP_RX_FIELDS) };
}

export async function requestToJoinAction(
  clientId: string,
): Promise<MemberResult<{ clientId: string; name: string }>> {
  const result = await asShopper((client) =>
    client.mutation(api.members.requestToJoin, { clientId: clientId as Id<"clients"> }),
  );
  if (result.ok) refresh();
  return result;
}

export async function requestPricesAction(): Promise<MemberResult<{ skuCount: number }>> {
  return asShopper((client) => client.mutation(api.members.requestPrices, {}));
}

export async function requestRxAction(input: RxRequestInput): Promise<MemberResult<null>> {
  const result = await asShopper((client) => client.mutation(api.members.requestRxApproval, input));
  if (!result.ok) return { ok: false, refusal: withRxField(result.refusal) };
  refresh();
  return result;
}

export async function renewLicenseAction(input: RxRenewInput): Promise<MemberResult<null>> {
  const result = await asShopper((client) => client.mutation(api.members.renewLicense, input));
  if (!result.ok) return { ok: false, refusal: withRxField(result.refusal) };
  refresh();
  return result;
}

export type LicenseUpload = FunctionReturnType<typeof api.licenseDocuments.uploadUrl>;

/** A presigned PUT URL for one license document, under the shopper's own key prefix. */
export async function licenseUploadAction(file: {
  name: string;
  contentType: string;
  size: number;
}): Promise<MemberResult<LicenseUpload>> {
  return asShopper((client) => client.action(api.licenseDocuments.uploadUrl, file));
}
