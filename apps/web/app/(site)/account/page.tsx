import type { Metadata } from "next";
import Link from "next/link";

import { AccountInsightsSummary } from "@/components/account/account-insights-summary";
import { AccountShell } from "@/components/account/account-shell";
import { BuyAgainPatternsList } from "@/components/account/buy-again-patterns-list";
import { CustomerUnmatched } from "@/components/account/customer-unmatched";
import { MembershipSummary } from "@/components/account/membership-summary";
import { OrderList } from "@/components/account/order-list";
import { OrderSourceLegend } from "@/components/account/order-source-badge";
import { SubscriptionSummary } from "@/components/account/subscription-list";
import { getCustomerSession } from "@/lib/commerce/customer-session";
import {
  getAccountInsightsForCustomer,
  getBuyAgainPatternsForCustomer,
  getMembershipsForCustomer,
  getRecentOrdersForCustomer,
  getSubscriptionsForCustomer,
} from "@/lib/commerce/queries";
import { formatPrice } from "@/lib/utils";

export const metadata: Metadata = {
  title: "Account overview",
};

export default async function AccountOverviewPage() {
  const session = await getCustomerSession();

  if (!session.matched) {
    return (
      <AccountShell
        title="Account overview"
        description="Review your order history, buy again from past purchases, and manage recurring orders."
      >
        <CustomerUnmatched email={session.email} />
      </AccountShell>
    );
  }

  const { customer, email, clerkUserId } = session;
  const [orders, buyAgain, memberships, subscriptions, insights] =
    await Promise.all([
      getRecentOrdersForCustomer(clerkUserId, email, 5),
      getBuyAgainPatternsForCustomer(clerkUserId, email, { limit: 6 }),
      getMembershipsForCustomer(clerkUserId),
      getSubscriptionsForCustomer(clerkUserId, { limit: 5, email }),
      getAccountInsightsForCustomer(clerkUserId, email),
    ]);

  const displayName =
    customer.displayName ??
    [customer.firstName, customer.lastName].filter(Boolean).join(" ") ??
    customer.email;

  return (
    <AccountShell
      title={`Welcome back${displayName ? `, ${displayName}` : ""}`}
      description="One order history for every checkout — including Square sandbox — plus reorder, patterns, and Subscribe & Save."
    >
      <div className="grid items-start gap-6 lg:grid-cols-3">
        <section className="rounded-lg border border-border bg-surface p-5 lg:col-span-1">
          <p className="font-display text-xs font-medium uppercase tracking-wide text-muted">
            Lifetime value
          </p>
          <p className="mt-2 font-display text-3xl font-semibold text-ink">
            {formatPrice(customer.totalSpent)}
          </p>
          <p className="mt-2 font-display text-sm text-ink-secondary">
            {customer.ordersCount}{" "}
            {customer.ordersCount === 1 ? "order" : "orders"} on file
          </p>
          <div className="mt-4 space-y-2">
            <Link
              href="/account/orders"
              className="block font-display text-sm font-medium text-primary hover:underline"
            >
              View full order history
            </Link>
            <Link
              href="/account/subscriptions"
              className="block font-display text-sm font-medium text-primary hover:underline"
            >
              Manage recurring orders
            </Link>
          </div>
        </section>

        <section className="rounded-lg border border-border bg-bg p-5 lg:col-span-2">
          <div className="flex items-center justify-between gap-3">
            <h2 className="font-display text-lg font-semibold text-ink">
              Recent orders
            </h2>
            <Link
              href="/account/orders"
              className="font-display text-sm font-medium text-primary hover:underline"
            >
              View all
            </Link>
          </div>
          <div className="mt-2">
            <OrderSourceLegend />
          </div>
          <div className="mt-4">
            <OrderList
              orders={orders}
              emptyMessage="No orders yet. Place a checkout (sandbox is fine) and it will show up here."
            />
          </div>
        </section>
      </div>

      <div className="mt-8 space-y-8">
        <AccountInsightsSummary insights={insights} />
        <SubscriptionSummary subscriptions={subscriptions} />
        <MembershipSummary memberships={memberships} />

        <section>
          <div className="mb-4 flex items-center justify-between gap-3">
            <div>
              <h2 className="font-display text-lg font-semibold text-ink">
                Buy again
              </h2>
              <p className="mt-1 text-sm text-ink-secondary">
                Products ranked by how often you order them.
              </p>
            </div>
            <Link
              href="/account/buy-again"
              className="font-display text-sm font-medium text-primary hover:underline"
            >
              View all
            </Link>
          </div>
          <BuyAgainPatternsList patterns={buyAgain} />
        </section>
      </div>
    </AccountShell>
  );
}
