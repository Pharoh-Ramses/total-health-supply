import type { Metadata } from "next";
import Link from "next/link";

import { AccountShell } from "@/components/account/account-shell";
import { ZoneLink } from "@/components/zone-link";
import { CustomerUnmatched } from "@/components/account/customer-unmatched";
import { MembershipSummary } from "@/components/account/membership-summary";
import { getCustomerSession } from "@/lib/commerce/customer-session";
import { getMembershipsForCustomer } from "@/lib/commerce/queries";

export const metadata: Metadata = {
  title: "Memberships",
};

export default async function AccountMembershipsPage() {
  const session = await getCustomerSession();

  if (!session.matched) {
    return (
      <AccountShell
        title="Memberships"
        description="View practice or wholesale membership plans linked to your account."
      >
        <CustomerUnmatched email={session.email} />
      </AccountShell>
    );
  }

  const memberships = await getMembershipsForCustomer(session.clerkUserId);

  return (
    <AccountShell
      title="Memberships"
      description="Practice and wholesale membership plans tied to this account."
    >
      {memberships.length > 0 ? (
        <MembershipSummary memberships={memberships} showManageLink={false} />
      ) : (
        <div className="rounded-lg border border-border bg-surface px-6 py-10 text-center">
          <p className="font-display text-sm text-ink-secondary">
            No memberships on file for this account yet.
          </p>
          <p className="mt-2 text-sm text-ink-secondary">
            Need a practice account or wholesale plan? Contact support and we
            will link it here.
          </p>
          <ZoneLink
            href="/contact"
            className="mt-4 inline-flex font-display text-sm font-medium text-primary hover:underline"
          >
            Contact support
          </ZoneLink>
        </div>
      )}

      <div className="mt-8 rounded-lg border border-border bg-bg p-5">
        <h2 className="font-display text-base font-semibold text-ink">
          Recurring supply orders
        </h2>
        <p className="mt-2 text-sm text-ink-secondary">
          For standing product deliveries, use Subscribe &amp; Save — pause,
          resume, change frequency, or cancel anytime from your subscriptions
          settings.
        </p>
        <Link
          href="/account/subscriptions"
          className="mt-4 inline-flex font-display text-sm font-medium text-primary hover:underline"
        >
          Manage Subscribe &amp; Save
        </Link>
      </div>
    </AccountShell>
  );
}
