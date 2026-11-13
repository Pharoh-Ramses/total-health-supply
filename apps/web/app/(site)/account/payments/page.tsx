import type { Metadata } from "next";

import { PortalFrame } from "@/components/account/portal-frame";
import { PaymentMethods } from "@/components/payments/payment-methods";
import { getAccountPortal } from "@/lib/commerce/account";
import { getSquarePublicConfig, isSquareConfigured } from "@/lib/square/config";
import { listShopperCards, signedInShopper } from "@/lib/square/shopper-cards";

export const metadata: Metadata = { title: "Payment methods" };

export default async function AccountPaymentsPage() {
  const [shopper, membership] = await Promise.all([
    signedInShopper(),
    getAccountPortal(),
  ]);
  const config = getSquarePublicConfig();
  return (
    <PortalFrame
      title="Payment methods"
      description="Your cards, ready when you need them. Manage the payment methods for your own orders."
    >
      {!shopper ? (
        <p className="text-sm text-ink-secondary">
          Sign in to manage your payment methods.
        </p>
      ) : membership.kind !== "client" ? null : !config || !isSquareConfigured() ? (
        <p
          role="status"
          className="rounded-xl border border-border bg-surface p-6 text-sm text-ink-secondary"
        >
          Card management is temporarily unavailable. Please try again later or
          contact customer care.
        </p>
      ) : (
        <>
          <PaymentMethods
            initialCards={await listShopperCards(shopper.clerkUserId)}
            config={config}
            email={shopper.email}
          />
        </>
      )}
    </PortalFrame>
  );
}
