"use server";

import { revalidatePath } from "next/cache";
import { headers } from "next/headers";

import { requireWmsAccess } from "@/lib/require-wms-access";
import { invite, remove, revoke, type StaffResult } from "@/lib/staff";

const PAGE = "/settings/staff";

async function origin(): Promise<string> {
  const list = await headers();
  const host = list.get("x-forwarded-host") ?? list.get("host") ?? "localhost:3001";
  const proto = list.get("x-forwarded-proto") ?? (host.startsWith("localhost") ? "http" : "https");
  return `${proto}://${host}`;
}

export async function inviteStaff(email: string): Promise<StaffResult> {
  const actor = await requireWmsAccess();
  const result = await invite(actor, email, await origin());
  revalidatePath(PAGE);
  return result;
}

export async function revokeStaffInvitation(invitationId: string): Promise<StaffResult> {
  const actor = await requireWmsAccess();
  const result = await revoke(actor, invitationId);
  revalidatePath(PAGE);
  return result;
}

export async function removeStaff(userId: string): Promise<StaffResult> {
  const actor = await requireWmsAccess();
  const result = await remove(actor, userId);
  revalidatePath(PAGE);
  return result;
}
