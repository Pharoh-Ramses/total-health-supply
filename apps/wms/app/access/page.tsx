import { isClerkAPIResponseError } from "@clerk/nextjs/errors";
import { auth, clerkClient } from "@clerk/nextjs/server";
import { redirect } from "next/navigation";

import { WmsLogo } from "@/components/wms-logo";
import { WMS_ADMIN_ORG_SLUG } from "@/lib/wms-org";

import { AccessPanel } from "./access-panel";

export default async function AccessPage() {
  const { userId, orgSlug } = await auth.protect();
  if (orgSlug === WMS_ADMIN_ORG_SLUG) redirect("/");

  const clerk = await clerkClient();
  let organizationId: string | null = null;
  let canClaim = false;

  try {
    const organization = await clerk.organizations.getOrganization({
      slug: WMS_ADMIN_ORG_SLUG,
      includeMembersCount: true,
    });
    organizationId = organization.id;
    canClaim = (organization.membersCount ?? 0) === 0;
  } catch (error) {
    if (!isClerkAPIResponseError(error) || error.status !== 404) throw error;
    canClaim = true;
  }

  let isMember = false;
  if (organizationId) {
    const memberships = await clerk.users.getOrganizationMembershipList({ userId });
    isMember = memberships.data.some((membership) => membership.organization.id === organizationId);
  }

  return (
    <div className="flex min-h-dvh items-center justify-center bg-bg px-4 py-10">
      <div className="w-full max-w-md">
        <WmsLogo />
        <h1 className="mt-8 font-display text-3xl font-semibold tracking-tight">Warehouse access</h1>
        <AccessPanel organizationId={organizationId} isMember={isMember} canClaim={canClaim && !isMember} />
      </div>
    </div>
  );
}
