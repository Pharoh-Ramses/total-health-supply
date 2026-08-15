import Link from "next/link";

import type { AccountInsights } from "@/lib/commerce/purchase-patterns";
import { formatSubscriptionFrequency } from "@/lib/cart/subscribe";
import { formatPrice } from "@/lib/utils";

type AccountInsightsSummaryProps = {
  insights: AccountInsights;
};

export function AccountInsightsSummary({
  insights,
}: AccountInsightsSummaryProps) {
  const stats = [
    {
      label: "Orders (90 days)",
      value: String(insights.ordersLast90Days),
    },
    {
      label: "Spend (90 days)",
      value: formatPrice(insights.spentLast90Days),
    },
    {
      label: "Products ordered",
      value: String(insights.uniqueProducts),
    },
    {
      label: "Restock suggestions",
      value: String(insights.suggestedRestocks.length),
    },
  ];

  return (
    <section className="rounded-lg border border-border bg-bg p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="font-display text-lg font-semibold text-ink">
            Ordering patterns
          </h2>
          <p className="mt-1 text-sm text-ink-secondary">
            Restock cues from your full order history, including Square test
            checkouts.
          </p>
        </div>
        <Link
          href="/account/patterns"
          className="font-display text-sm font-medium text-primary hover:underline"
        >
          View patterns
        </Link>
      </div>

      <dl className="mt-5 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {stats.map((stat) => (
          <div
            key={stat.label}
            className="rounded-md border border-border bg-surface px-4 py-3"
          >
            <dt className="font-display text-xs text-muted">{stat.label}</dt>
            <dd className="mt-1 font-display text-xl font-semibold text-ink">
              {stat.value}
            </dd>
          </div>
        ))}
      </dl>

      {insights.suggestedRestocks.length > 0 ? (
        <ul className="mt-5 space-y-2">
          {insights.suggestedRestocks.slice(0, 3).map((pattern) => (
            <li
              key={pattern.key}
              className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-border bg-surface px-4 py-3"
            >
              <div className="min-w-0">
                <p className="truncate font-display text-sm font-semibold text-ink">
                  {pattern.name}
                </p>
                <p className="mt-1 font-display text-xs text-muted">
                  Ordered {pattern.timesOrdered} times
                  {pattern.suggestedFrequency
                    ? ` · Suggest ${formatSubscriptionFrequency(pattern.suggestedFrequency)}`
                    : ""}
                </p>
              </div>
              {pattern.productSlug ? (
                <Link
                  href={`/products/${pattern.productSlug}`}
                  className="font-display text-xs font-medium text-primary hover:underline"
                >
                  View
                </Link>
              ) : null}
            </li>
          ))}
        </ul>
      ) : (
        <p className="mt-5 font-display text-sm text-ink-secondary">
          Place a couple of reorders and we will highlight cadence suggestions
          here — or start a Subscribe &amp; Save standing order at checkout.
        </p>
      )}
    </section>
  );
}
