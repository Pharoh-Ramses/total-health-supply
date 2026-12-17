import type { Metadata } from "next";
import Link from "next/link";
import { api } from "@ths/backend/api";

import { PortalFrame } from "@/components/account/portal-frame";
import { AutoReorders } from "@/components/account/auto-reorders";
import { accountClient, getAccountPortal } from "@/lib/commerce/account";
import { listShopperCards, signedInShopper } from "@/lib/square/shopper-cards";

const unavailableList = {
  availability: { enabled: false, reason: "Automatic purchasing is not enabled and configured." },
  consentVersion: "auto-reorders-v1",
  pricingRule: "Lower of approved company price and retail minus 5%, without stacking. Shipping $0; tax $0. Charges at 12:00 UTC, not a delivery guarantee.",
  plans: [],
};

function recurringUnavailable(error: unknown) {
  return error instanceof Error && error.message.includes("Could not find public function");
}

export const metadata: Metadata = { title: "Auto-reorders" };

export default async function AutoReordersPage() {
  const portal = await getAccountPortal();
  if (portal.kind !== "client") {
    return (
      <PortalFrame title="Auto-reorders" personal>
        <section className="rounded-xl border border-border bg-bg p-5 text-sm leading-6">
          <h2 className="font-semibold">Need to order the same supplies again?</h2>
          <p className="mt-2 text-ink-secondary">
            Use Buy again for a one-time order. Automatic schedules require
            an approved practice and a separate payment authorization.
          </p>
          <Link href="/account/orders" className="mt-2 inline-flex min-h-11 items-center font-semibold text-primary hover:underline">
            Find previous orders
          </Link>
        </section>
      </PortalFrame>
    );
  }
  const client = await accountClient();
  const [data, catalog, customer, shopper] = await Promise.all([
    client.query(api.recurring.list, {}).catch((error: unknown) => {
      if (recurringUnavailable(error)) return unavailableList;
      throw error;
    }),
    client.query(api.account.catalog, {}),
    client.query(api.commerce.getCustomer, {}),
    signedInShopper(),
  ]);
  const approved = portal.client.membership === "approved";
  const cards = approved && data.availability.enabled && shopper
    ? await listShopperCards(shopper.clerkUserId).then(
      value => ({ kind: "ready" as const, value }),
      () => ({ kind: "unavailable" as const }),
    )
    : { kind: "ready" as const, value: [] };
  return (
    <PortalFrame
      title="Auto-reorders"
      description={approved && data.availability.enabled ? "Put routine supplies on a schedule, with a saved card and a maximum charge you approve." : undefined}
    >
      <AutoReorders data={data} catalog={catalog} cards={cards} approved={approved} defaults={{ shipping: customer?.shipping, billing: customer?.billing }} />
    </PortalFrame>
  );
}
