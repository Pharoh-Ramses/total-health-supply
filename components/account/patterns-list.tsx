import Link from "next/link";

import { ReorderButton } from "@/components/account/reorder-button";
import {
  formatSubscriptionFrequency,
} from "@/lib/cart/subscribe";
import {
  formatMedianDays,
  type PurchasePattern,
} from "@/lib/commerce/purchase-patterns";
import { formatOrderDate } from "@/lib/commerce/format";
import { formatPrice } from "@/lib/utils";

type PatternsListProps = {
  patterns: PurchasePattern[];
  emptyMessage?: string;
  showSuggestion?: boolean;
};

export function PatternsList({
  patterns,
  emptyMessage = "Order a few times and we will surface restock patterns here.",
  showSuggestion = true,
}: PatternsListProps) {
  if (patterns.length === 0) {
    return (
      <div className="rounded-lg border border-border bg-surface px-6 py-10 text-center">
        <p className="font-display text-sm text-ink-secondary">{emptyMessage}</p>
        <Link
          href="/products"
          className="mt-4 inline-flex font-display text-sm font-medium text-primary hover:underline"
        >
          Browse catalog
        </Link>
      </div>
    );
  }

  return (
    <div className="overflow-hidden rounded-lg border border-border">
      <ul className="divide-y divide-border">
        {patterns.map((pattern) => (
          <li
            key={pattern.key}
            className="flex flex-col gap-4 bg-bg px-5 py-4 sm:flex-row sm:items-center sm:justify-between"
          >
            <div className="min-w-0 space-y-2">
              {pattern.productSlug ? (
                <Link
                  href={`/products/${pattern.productSlug}`}
                  className="font-display text-sm font-semibold text-ink hover:text-primary"
                >
                  {pattern.name}
                </Link>
              ) : (
                <p className="font-display text-sm font-semibold text-ink">
                  {pattern.name}
                </p>
              )}
              <p className="font-display text-xs text-muted">
                Ordered {pattern.timesOrdered}{" "}
                {pattern.timesOrdered === 1 ? "time" : "times"}
                {pattern.sku ? ` · SKU ${pattern.sku}` : ""}
                {` · Avg qty ${pattern.averageQuantity}`}
              </p>
              <p className="font-display text-xs text-ink-secondary">
                Last ordered {formatOrderDate(pattern.lastOrderedAt)}
                {showSuggestion
                  ? ` · ${formatMedianDays(pattern.medianDaysBetween)}`
                  : ""}
                {showSuggestion && pattern.suggestedFrequency
                  ? ` · Suggest ${formatSubscriptionFrequency(pattern.suggestedFrequency)}`
                  : ""}
              </p>
            </div>

            <div className="flex shrink-0 flex-col items-start gap-3 sm:items-end">
              <p className="font-display text-sm font-semibold text-ink">
                {formatPrice(pattern.totalSpent)}
                <span className="ml-1 font-display text-xs font-normal text-muted">
                  lifetime
                </span>
              </p>
              {pattern.canReorder && pattern.lastPurchaseId ? (
                <ReorderButton
                  kind="purchase"
                  id={pattern.lastPurchaseId}
                  label="Reorder"
                />
              ) : pattern.productSlug ? (
                <Link
                  href={`/products/${pattern.productSlug}`}
                  className="inline-flex h-9 items-center justify-center rounded-md border border-border bg-surface px-3.5 font-display text-sm font-medium text-ink transition-colors hover:bg-surface-raised"
                >
                  View product
                </Link>
              ) : null}
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}
