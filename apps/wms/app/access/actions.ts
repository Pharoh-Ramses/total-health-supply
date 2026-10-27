"use server";

import { isClerkAPIResponseError } from "@clerk/nextjs/errors";
import { auth, clerkClient } from "@clerk/nextjs/server";

import { WMS_ADMIN_ORG_NAME, WMS_ADMIN_ORG_SLUG } from "@/lib/wms-org";

export async function claimAdminOrganization(): Promise<{ organizationId: string } | { error: string }> {
  const { userId } = await auth.protect();
  const clerk = await clerkClient();

  try {
    const existing = await clerk.organizations.getOrganization({
      slug: WMS_ADMIN_ORG_SLUG,
      includeMembersCount: true,
    });
    const memberships = await clerk.users.getOrganizationMembershipList({ userId });
    const alreadyMember = memberships.data.some(
      (membership) => membership.organization.id === existing.id,
    );
    if (alreadyMember) return { organizationId: existing.id };
    if ((existing.membersCount ?? 0) > 0) {
      return { error: "This account is not a member of the warehouse organization." };
    }
    await clerk.organizations.createOrganizationMembership({
      organizationId: existing.id,
      userId,
      role: "org:admin",
    });
    return { organizationId: existing.id };
  } catch (error) {
    if (!isClerkAPIResponseError(error) || error.status !== 404) {
      throw error;
    }
  }

  const created = await clerk.organizations.createOrganization({
    name: WMS_ADMIN_ORG_NAME,
    slug: WMS_ADMIN_ORG_SLUG,
    createdBy: userId,
  });
  return { organizationId: created.id };
}
