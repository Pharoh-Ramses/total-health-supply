import Link from "next/link";

import { ReorderButton } from "@/components/account/reorder-button";
import { formatOrderDate } from "@/lib/commerce/format";
import type { PurchasePattern } from "@/lib/commerce/purchase-patterns";
import { formatPrice } from "@/lib/utils";

type BuyAgainPatternsListProps = {
  patterns: PurchasePattern[];
  emptyMessage?: string;
};

/**
 * Deduplicated buy-again grid ranked by how often the product was ordered.
 */
export function BuyAgainPatternsList({
  patterns,
  emptyMessage = "No previous purchases to show yet.",
}: BuyAgainPatternsListProps) {
  if (patterns.length === 0) {
    return (
      <div className="rounded-lg border border-border bg-surface px-6 py-8 text-center">
        <p className="font-display text-sm text-ink-secondary">{emptyMessage}</p>
      </div>
    );
  }

  return (
    <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
      {patterns.map((pattern) => (
        <article
          key={pattern.key}
          className="flex h-full flex-col rounded-lg border border-border bg-bg p-4"
        >
          <div className="min-w-0 flex-1">
            {pattern.productSlug ? (
              <Link
                href={`/products/${pattern.productSlug}`}
                className="line-clamp-2 font-display text-sm font-semibold text-ink hover:text-primary"
              >
                {pattern.name}
              </Link>
            ) : (
              <p className="line-clamp-2 font-display text-sm font-semibold text-ink">
                {pattern.name}
              </p>
            )}
            {pattern.sku ? (
              <p className="mt-1 font-display text-xs text-muted">
                SKU {pattern.sku}
              </p>
            ) : null}
            <p className="mt-2 font-display text-xs text-muted">
              Ordered {pattern.timesOrdered}{" "}
              {pattern.timesOrdered === 1 ? "time" : "times"} · Last{" "}
              {formatOrderDate(pattern.lastOrderedAt)}
            </p>
          </div>

          <div className="mt-4 flex items-center justify-between gap-3 border-t border-border pt-4">
            <div>
              <p className="font-display text-sm font-semibold text-ink">
                {formatPrice(pattern.totalSpent)}
              </p>
              <p className="font-display text-xs text-muted">
                Avg qty {pattern.averageQuantity}
              </p>
            </div>
            {pattern.canReorder && pattern.lastPurchaseId ? (
              <ReorderButton
                kind="purchase"
                id={pattern.lastPurchaseId}
                label="Buy again"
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
        </article>
      ))}
    </div>
  );
}
