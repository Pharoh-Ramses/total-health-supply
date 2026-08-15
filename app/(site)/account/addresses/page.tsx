import type { Metadata } from "next";
import Link from "next/link";

import { AddressCard } from "@/components/account/address-card";
import { AccountShell } from "@/components/account/account-shell";
import { CustomerUnmatched } from "@/components/account/customer-unmatched";
import { getCustomerSession } from "@/lib/commerce/customer-session";

export const metadata: Metadata = {
  title: "Addresses",
};

export default async function AccountAddressesPage() {
  const session = await getCustomerSession();

  if (!session.matched) {
    return (
      <AccountShell
        title="Addresses"
        description="Billing and shipping addresses from your order history."
      >
        <CustomerUnmatched email={session.email} />
      </AccountShell>
    );
  }

  const { customer } = session;

  return (
    <AccountShell
      title="Addresses"
      description="Addresses on file for your account. New Square checkouts update billing and shipping details automatically."
    >
      <div className="grid items-start gap-6 lg:grid-cols-2">
        <AddressCard
          title="Billing address"
          address={customer.billing}
          emptyMessage="No billing address on file yet. Complete a checkout to save one."
        />
        <AddressCard
          title="Shipping address"
          address={customer.shipping}
          emptyMessage="No shipping address on file yet."
        />
      </div>

      <p className="mt-6 text-sm text-ink-secondary">
        Need to correct an address? Contact support or place a new order with
        the updated details.{" "}
        <Link href="/account/orders" className="font-medium text-primary hover:underline">
          View recent orders
        </Link>{" "}
        to confirm the address used on past shipments.
      </p>
    </AccountShell>
  );
}
