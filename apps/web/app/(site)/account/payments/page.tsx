import type { Metadata } from "next";
import { ZoneLink } from "@/components/zone-link";
import { api } from "@ths/backend/api";

import { PortalFrame } from "@/components/account/portal-frame";
import { Net30CreditCard } from "@/components/payments/net-30-credit-card";
import { PaymentMethods } from "@/components/payments/payment-methods";
import { accountClient, getAccountPortal } from "@/lib/commerce/account";
import { getSquarePublicConfig, isSquareConfigured } from "@/lib/square/config";
import { listShopperCards, signedInShopper } from "@/lib/square/shopper-cards";

export const metadata: Metadata = { title: "Payment methods" };

export default async function AccountPaymentsPage() {
  const [shopper, membership] = await Promise.all([
    signedInShopper(),
    getAccountPortal(),
  ]);
  const creditTerms =
    shopper && membership.kind === "client"
      ? await accountClient()
          .then((client) => client.query(api.account.creditTerms, {}))
          .catch(() => null)
      : null;
  const config = getSquarePublicConfig();
  return (
    <PortalFrame
      title="Payment methods"
      description="Track your practice's Net 30 credit balance and open invoices, or manage saved cards for your orders."
    >
      {!shopper ? (
        <p className="text-sm text-ink-secondary">
          Sign in to manage your payment methods.
        </p>
      ) : membership.kind !== "client" ? null : (
        <>
          {creditTerms ? <Net30CreditCard data={creditTerms} /> : null}
          {!config || !isSquareConfigured() ? (
            <p
              role="status"
              className="rounded-xl border border-border bg-surface p-6 text-sm text-ink-secondary"
            >
              Card management is temporarily unavailable. Please try again later
              or{" "}
              <ZoneLink href="/contact" className="font-medium text-primary hover:underline">
                contact customer care
              </ZoneLink>.
            </p>
          ) : (
            <SavedCards
              clerkUserId={shopper.clerkUserId}
              email={shopper.email}
              config={config}
            />
          )}
        </>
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
        <ZoneLink href="/contact" className="font-medium text-primary hover:underline">
          contact customer care
        </ZoneLink>
        .
      </p>
    );
  return <PaymentMethods initialCards={cards} config={config} email={email} />;
}
