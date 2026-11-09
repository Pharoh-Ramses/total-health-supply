import { v, type Infer } from "convex/values";

import { qboEnvironmentV, qboItemV, type ReadBinding } from "./protocol";

export const SAVE_GRACE_MS = 60_000;
export const SAVE_KEPT = Number.MAX_SAFE_INTEGER;

export const saveStatusV = v.union(v.literal("open"), v.literal("current"), v.literal("retained"), v.literal("failed"));

export const qboSaveFields = {
  orgId: v.string(),
  environment: qboEnvironmentV,
  realmId: v.string(),
  companyName: v.union(v.string(), v.null()),
  status: saveStatusV,
  startedAt: v.number(),
  expiresAt: v.number(),
  finishedAt: v.union(v.number(), v.null()),
  retainUntil: v.number(),
  countAtStart: v.number(),
  itemCount: v.number(),
  pageCount: v.number(),
  nextStart: v.number(),
};

export const qboSavedItemFields = { page: v.number(), position: v.number(), ...qboItemV.fields };

export const saveRefusalV = v.union(
  v.literal("duplicate_id"),
  v.literal("count_mismatch"),
  v.literal("out_of_order"),
  v.literal("closed"),
);
export type SaveRefusal = Infer<typeof saveRefusalV>;

export function sameSaveKey(
  save: { orgId: string; environment: string; realmId: string },
  read: Pick<ReadBinding, "orgId" | "environment" | "realmId">,
): boolean {
  return save.orgId === read.orgId && save.environment === read.environment && save.realmId === read.realmId;
}
