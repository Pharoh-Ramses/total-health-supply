import type { Metadata } from "next";

import { AccountShell } from "@/components/account/account-shell";
import { CustomerUnmatched } from "@/components/account/customer-unmatched";
import { SubscriptionList } from "@/components/account/subscription-list";
import { getCustomerSession } from "@/lib/commerce/customer-session";
import { getSubscriptionsForCustomer } from "@/lib/payload/commerce-queries";
import Link from "next/link";

export const metadata: Metadata = {
  title: "Subscriptions",
};

export default async function AccountSubscriptionsPage() {
  const session = await getCustomerSession();

  if (!session.matched) {
    return (
      <AccountShell
        title="Subscribe & Save"
        description="Manage standing orders for weekly, biweekly, or monthly delivery."
      >
        <CustomerUnmatched email={session.email} />
      </AccountShell>
    );
  }

  const subscriptions = await getSubscriptionsForCustomer(session.customer.id, {
    includeCancelled: true,
    email: session.email,
  });

  return (
    <AccountShell
      title="Subscribe & Save"
      description="Account settings for recurring orders — change quantity or frequency, pause, resume, or cancel anytime."
    >
      <div className="mb-6 rounded-lg border border-border bg-surface px-5 py-4">
        <p className="font-display text-sm text-ink-secondary">
          Standing orders created at checkout (including Square sandbox) appear
          here after you choose Subscribe &amp; Save on a product. One-time
          purchases stay under{" "}
          <Link
            href="/account/orders"
            className="font-medium text-primary hover:underline"
          >
            Orders
          </Link>
          . Looking for restock cadence ideas from one-time orders?{" "}
          <Link
            href="/account/patterns"
            className="font-medium text-primary hover:underline"
          >
            Review ordering patterns
          </Link>
          .
        </p>
      </div>
      <SubscriptionList subscriptions={subscriptions} />
    </AccountShell>
  );
}
