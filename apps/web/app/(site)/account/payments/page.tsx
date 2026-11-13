import type { Metadata } from "next";

import { AccountShell } from "@/components/account/account-shell";
import { PaymentMethods } from "@/components/payments/payment-methods";
import { ZoneLink } from "@/components/zone-link";
import { getMemberStatus } from "@/lib/members/queries";
import { getSquarePublicConfig, isSquareConfigured } from "@/lib/square/config";
import { listShopperCards, signedInShopper } from "@/lib/square/shopper-cards";

export const metadata: Metadata = { title: "Payment methods" };

export default async function AccountPaymentsPage() {
  const [shopper, membership] = await Promise.all([
    signedInShopper(),
    getMemberStatus(),
  ]);
  const config = getSquarePublicConfig();
  return (
    <AccountShell
      title="Payment methods"
      description="Your cards, ready when you need them. Manage the payment methods for your own orders."
    >
      {!shopper ? (
        <p className="text-sm text-ink-secondary">
          Sign in to manage your payment methods.
        </p>
      ) : membership.kind === "none" ? (
        <div className="rounded-xl border border-border bg-surface p-6">
          <h2 className="font-display text-lg font-semibold text-ink">
            Complete your practice profile
          </h2>
          <p className="mt-2 text-sm text-ink-secondary">
            Tell us about your practice to finish setting up your account.
          </p>
          <ZoneLink
            href="/welcome"
            className="mt-4 inline-block text-sm font-medium text-primary hover:underline"
          >
            Set up your practice
          </ZoneLink>
        </div>
      ) : !config || !isSquareConfigured() ? (
        <p
          role="status"
          className="rounded-xl border border-border bg-surface p-6 text-sm text-ink-secondary"
        >
          Card management is temporarily unavailable. Please try again later or
          contact customer care.
        </p>
      ) : (
        <>
          {membership.client.membership === "pending" ? (
            <p className="mb-6 rounded-lg border border-border bg-surface p-4 text-sm text-ink-secondary">
              Your practice is awaiting approval. You can manage your own cards
              while our team reviews your membership.
            </p>
          ) : null}
          <PaymentMethods
            initialCards={await listShopperCards(shopper.clerkUserId)}
            config={config}
            email={shopper.email}
          />
        </>
      )}
    </AccountShell>
  );
}
