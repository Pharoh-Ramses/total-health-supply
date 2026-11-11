"use server";

import { clerkClient } from "@clerk/nextjs/server";
import type { Id } from "@ths/backend/dataModel";

import { inviteUser, type InviteResult } from "@/lib/client-invite";
import { requireWmsAccess } from "@/lib/require-wms-access";
import { wmsCommand } from "@/lib/wms-command";

export async function inviteClientUser(
  clientId: Id<"clients">,
  email: string,
): Promise<InviteResult> {
  const actor = await requireWmsAccess();
  return await inviteUser(clientId, email, {
    env: process.env,
    invite: (args) => wmsCommand(actor, "client.inviteUser", args),
    clerk: clerkClient,
  });
}
