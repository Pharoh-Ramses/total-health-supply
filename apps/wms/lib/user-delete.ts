import "server-only";

import type { Id } from "@ths/backend/dataModel";

import type { WmsCommandArgs, WmsCommandResult } from "@/lib/wms-command";

export type DeleteUserResult =
  | { ok: true; warning: string | null }
  | { ok: false; code: string; message: string };

export type DeleteClerk = {
  organizations: {
    getOrganizationMembershipList(params: {
      organizationId: string;
      userId: string[];
      limit: number;
    }): Promise<{ data: unknown[] }>;
  };
  users: { deleteUser(userId: string): Promise<unknown> };
};

export type DeleteDeps = {
  adminOrgId: string;
  remove: (
    args: WmsCommandArgs<"user.delete">,
  ) => Promise<WmsCommandResult<"user.delete">>;
  clerk: () => Promise<DeleteClerk>;
};

function notFound(error: unknown): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    "status" in error &&
    error.status === 404
  );
}

/**
 * Deletes a person who never ordered, then their shop sign-in. The admin
 * organization check only reads, so it runs first; the Convex refusals run
 * next, before anything in Clerk that cannot be undone.
 */
export async function deleteUser(
  customerId: Id<"storefrontCustomers">,
  clerkUserId: string | null,
  { adminOrgId, remove, clerk }: DeleteDeps,
): Promise<DeleteUserResult> {
  if (clerkUserId !== null) {
    try {
      const staff = await (
        await clerk()
      ).organizations.getOrganizationMembershipList({
        organizationId: adminOrgId,
        userId: [clerkUserId],
        limit: 1,
      });
      if (staff.data.length > 0) {
        return {
          ok: false,
          code: "staff_account",
          message:
            "This sign-in belongs to a WMS staff member, so it cannot be deleted here.",
        };
      }
    } catch (error) {
      if (!notFound(error)) {
        console.error("Clerk staff check failed", error);
        return {
          ok: false,
          code: "clerk_unreachable",
          message:
            "Clerk did not answer, so nothing was deleted. Try again in a moment.",
        };
      }
    }
  }

  const removed = await remove({ customerId, clerkUserId });
  if (!removed.ok) return removed;
  if (removed.result.clerkUserId === null) return { ok: true, warning: null };

  try {
    await (await clerk()).users.deleteUser(removed.result.clerkUserId);
  } catch (error) {
    if (!notFound(error)) {
      console.error("Clerk user delete failed", error);
      return {
        ok: true,
        warning:
          "The person is deleted, but their shop sign-in could not be removed. Delete it in Clerk.",
      };
    }
  }
  return { ok: true, warning: null };
}
