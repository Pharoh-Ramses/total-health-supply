"use server";

import { clerkClient } from "@clerk/nextjs/server";
import type { Id } from "@ths/backend/dataModel";

import { requireWmsAccess } from "@/lib/require-wms-access";
import { deleteUser, type DeleteUserResult } from "@/lib/user-delete";
import { wmsCommand } from "@/lib/wms-command";

export async function deleteShopUser(
  customerId: Id<"storefrontCustomers">,
  clerkUserId: string | null,
): Promise<DeleteUserResult> {
  const actor = await requireWmsAccess();
  return await deleteUser(customerId, clerkUserId, {
    adminOrgId: actor.orgId,
    remove: (args) => wmsCommand(actor, "user.delete", args),
    clerk: clerkClient,
  });
}
