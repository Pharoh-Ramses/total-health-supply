import type { Metadata } from "next";
import Link from "next/link";

import { AccountShell } from "@/components/account/account-shell";
import { CustomerUnmatched } from "@/components/account/customer-unmatched";
import { PatternsList } from "@/components/account/patterns-list";
import { getCustomerSession } from "@/lib/commerce/customer-session";
import {
  getAccountInsightsForCustomer,
  getPurchasePatternsForCustomer,
} from "@/lib/payload/commerce-queries";
import { formatPrice } from "@/lib/utils";

export const metadata: Metadata = {
  title: "Ordering patterns",
};

export default async function AccountPatternsPage() {
  const session = await getCustomerSession();

  if (!session.matched) {
    return (
      <AccountShell
        title="Ordering patterns"
        description="See which SKUs you reorder most and suggested restock cadences."
      >
        <CustomerUnmatched email={session.email} />
      </AccountShell>
    );
  }

  const [patterns, insights] = await Promise.all([
    getPurchasePatternsForCustomer(session.customer.id, session.email),
    getAccountInsightsForCustomer(session.customer.id, session.email),
  ]);

  const restocks = insights.suggestedRestocks;

  return (
    <AccountShell
      title="Ordering patterns"
      description="Restock cues from your unified purchase history — including Square sandbox test orders."
    >
      <dl className="mb-8 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-lg border border-border bg-surface px-4 py-3">
          <dt className="font-display text-xs text-muted">Lifetime products</dt>
          <dd className="mt-1 font-display text-2xl font-semibold text-ink">
            {insights.uniqueProducts}
          </dd>
        </div>
        <div className="rounded-lg border border-border bg-surface px-4 py-3">
          <dt className="font-display text-xs text-muted">Orders (90 days)</dt>
          <dd className="mt-1 font-display text-2xl font-semibold text-ink">
            {insights.ordersLast90Days}
          </dd>
        </div>
        <div className="rounded-lg border border-border bg-surface px-4 py-3">
          <dt className="font-display text-xs text-muted">Spend (90 days)</dt>
          <dd className="mt-1 font-display text-2xl font-semibold text-ink">
            {formatPrice(insights.spentLast90Days)}
          </dd>
        </div>
        <div className="rounded-lg border border-border bg-surface px-4 py-3">
          <dt className="font-display text-xs text-muted">Restock ideas</dt>
          <dd className="mt-1 font-display text-2xl font-semibold text-ink">
            {restocks.length}
          </dd>
        </div>
      </dl>

      {restocks.length > 0 ? (
        <section className="mb-10">
          <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
            <div>
              <h2 className="font-display text-lg font-semibold text-ink">
                Suggested restocks
              </h2>
              <p className="mt-1 text-sm text-ink-secondary">
                Based on how often you reorder these SKUs. Convert any of them
                to Subscribe &amp; Save at checkout for a standing delivery.
              </p>
            </div>
            <Link
              href="/account/subscriptions"
              className="font-display text-sm font-medium text-primary hover:underline"
            >
              Manage subscriptions
            </Link>
          </div>
          <PatternsList patterns={restocks} showSuggestion />
        </section>
      ) : null}

      <section>
        <div className="mb-4">
          <h2 className="font-display text-lg font-semibold text-ink">
            All purchase patterns
          </h2>
          <p className="mt-1 text-sm text-ink-secondary">
            Ranked by how often each product appears in your order history.
          </p>
        </div>
        <PatternsList patterns={patterns} />
      </section>
    </AccountShell>
  );
}
