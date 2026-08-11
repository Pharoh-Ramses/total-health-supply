import type { Metadata } from "next";

import { AccountShell } from "@/components/account/account-shell";
import { CustomerUnmatched } from "@/components/account/customer-unmatched";
import { SubscriptionList } from "@/components/account/subscription-list";
import { getCustomerSession } from "@/lib/commerce/customer-session";
import { getSubscriptionsForCustomer } from "@/lib/payload/commerce-queries";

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
  });

  return (
    <AccountShell
      title="Subscribe & Save"
      description="Manage standing orders. Pause, resume, change frequency, or cancel anytime."
    >
      <SubscriptionList subscriptions={subscriptions} />
    </AccountShell>
  );
}
