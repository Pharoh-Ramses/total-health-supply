import type { Metadata } from "next";
import Link from "next/link";

import { AccountShell } from "@/components/account/account-shell";
import { BuyAgainList } from "@/components/account/buy-again-list";
import { CustomerUnmatched } from "@/components/account/customer-unmatched";
import { MembershipSummary } from "@/components/account/membership-summary";
import { OrderList } from "@/components/account/order-list";
import { SubscriptionSummary } from "@/components/account/subscription-list";
import { getCustomerSession } from "@/lib/commerce/customer-session";
import {
  getMembershipsForCustomer,
  getRecentOrdersForCustomer,
  getRecentPurchasesForCustomer,
  getSubscriptionsForCustomer,
} from "@/lib/payload/commerce-queries";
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
        description="Review your order history, buy again from past purchases, and manage your profile."
      >
        <CustomerUnmatched email={session.email} />
      </AccountShell>
    );
  }

  const { customer, email } = session;
  const [orders, purchases, memberships, subscriptions] = await Promise.all([
    getRecentOrdersForCustomer(customer.id, email, 5),
    getRecentPurchasesForCustomer(customer.id, email, 6),
    getMembershipsForCustomer(customer.id),
    getSubscriptionsForCustomer(customer.id, { limit: 5 }),
  ]);

  const displayName =
    customer.displayName ??
    [customer.firstName, customer.lastName].filter(Boolean).join(" ") ??
    customer.email;

  return (
    <AccountShell
      title={`Welcome back${displayName ? `, ${displayName}` : ""}`}
      description="Review recent orders, buy again from past purchases, and manage your account."
    >
      <div className="grid gap-6 lg:grid-cols-3">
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
          <div className="mt-4">
            <OrderList
              orders={orders}
              emptyMessage="No orders found for this account yet."
            />
          </div>
        </section>
      </div>

      <div className="mt-8 space-y-8">
        <SubscriptionSummary subscriptions={subscriptions} />
        <MembershipSummary memberships={memberships} />

        <section>
          <div className="mb-4 flex items-center justify-between gap-3">
            <div>
              <h2 className="font-display text-lg font-semibold text-ink">
                Buy again
              </h2>
              <p className="mt-1 text-sm text-ink-secondary">
                Quickly reorder items from your purchase history.
              </p>
            </div>
            <Link
              href="/account/buy-again"
              className="font-display text-sm font-medium text-primary hover:underline"
            >
              View all
            </Link>
          </div>
          <BuyAgainList purchases={purchases} />
        </section>
      </div>
    </AccountShell>
  );
}
