import type { Metadata } from "next";
import Link from "next/link";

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
        <SavedCards clerkUserId={shopper.clerkUserId} email={shopper.email} config={config} />
      )}
    </PortalFrame>
  );
}

async function SavedCards({
  clerkUserId,
  email,
  config,
}: {
  clerkUserId: string;
  email: string;
  config: NonNullable<ReturnType<typeof getSquarePublicConfig>>;
}) {
  const cards = await listShopperCards(clerkUserId).catch(() => null);
  if (!cards)
    return (
      <p
        role="status"
        className="rounded-xl border border-border bg-bg p-6 text-sm leading-6 text-ink-secondary"
      >
        We couldn&apos;t reach our card processor just now. Reload the page in a
        minute, or{" "}
        <Link href="/contact" className="font-medium text-primary hover:underline">
          contact customer care
        </Link>
        .
      </p>
    );
  return <PaymentMethods initialCards={cards} config={config} email={email} />;
}
