import Link from "next/link";

import { Badge } from "@/components/ui/badge";
import {
  formatOrderDate,
  formatOrderStatus,
  membershipStatusVariant,
} from "@/lib/commerce/format";
import type { PortalMembership } from "@/lib/payload/commerce-types";

type MembershipSummaryProps = {
  memberships: PortalMembership[];
  showManageLink?: boolean;
};

export function MembershipSummary({
  memberships,
  showManageLink = true,
}: MembershipSummaryProps) {
  if (memberships.length === 0) {
    return null;
  }

  return (
    <section className="rounded-lg border border-border bg-bg p-5">
      <div className="flex items-center justify-between gap-3">
        <h2 className="font-display text-lg font-semibold text-ink">Memberships</h2>
        {showManageLink ? (
          <Link
            href="/account/memberships"
            className="font-display text-sm font-medium text-primary hover:underline"
          >
            View all
          </Link>
        ) : null}
      </div>
      <ul className="mt-4 space-y-3">
        {memberships.map((membership) => (
          <li
            key={membership.id}
            className="flex flex-wrap items-center justify-between gap-3 rounded-md border border-border bg-surface px-4 py-3"
          >
            <div>
              <p className="font-display text-sm font-semibold text-ink">
                {membership.planName ?? "Membership"}
              </p>
              <p className="mt-1 font-display text-xs text-muted">
                {membership.startDate
                  ? `Started ${formatOrderDate(membership.startDate)}`
                  : "Start date unavailable"}
                {membership.endDate
                  ? ` · Ends ${formatOrderDate(membership.endDate)}`
                  : ""}
              </p>
            </div>
            {membership.status ? (
              <Badge variant={membershipStatusVariant(membership.status)}>
                {formatOrderStatus(membership.status)}
              </Badge>
            ) : null}
          </li>
        ))}
      </ul>
    </section>
  );
}
