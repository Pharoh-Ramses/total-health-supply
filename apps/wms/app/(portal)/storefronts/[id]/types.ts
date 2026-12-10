import type { FunctionReturnType } from "convex/server";
import { api } from "@ths/backend/api";

export type StorefrontDetail = NonNullable<
  FunctionReturnType<typeof api.storefronts.detail>
>;
export type StorefrontClient = NonNullable<StorefrontDetail["client"]>;
export type StorefrontWorkspaceData = Omit<StorefrontDetail, "client"> & {
  client: StorefrontClient;
};

export const DISTRIBUTION_LABELS: Record<
  "otc" | "provider_only" | "restricted" | "unclassified",
  string
> = {
  otc: "OTC",
  provider_only: "Provider only",
  restricted: "Restricted: controlled, compounded, or peptide",
  unclassified: "Unclassified",
};
