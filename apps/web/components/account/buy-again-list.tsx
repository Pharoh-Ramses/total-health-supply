import Link from "next/link";

import { ReorderButton } from "@/components/account/reorder-button";
import { formatOrderDate } from "@/lib/commerce/format";
import type { PortalPurchase } from "@/lib/payload/commerce-types";
import { formatPrice } from "@/lib/utils";

type BuyAgainListProps = {
  purchases: PortalPurchase[];
  emptyMessage?: string;
};

export function BuyAgainList({
  purchases,
  emptyMessage = "No previous purchases to show yet.",
}: BuyAgainListProps) {
  if (purchases.length === 0) {
    return (
      <div className="rounded-lg border border-border bg-surface px-6 py-8 text-center">
        <p className="font-display text-sm text-ink-secondary">{emptyMessage}</p>
      </div>
    );
  }

  return (
    <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
      {purchases.map((purchase) => (
        <article
          key={purchase.id}
          className="flex h-full flex-col rounded-lg border border-border bg-bg p-4"
        >
          <div className="min-w-0 flex-1">
            {purchase.productSlug ? (
              <Link
                href={`/products/${purchase.productSlug}`}
                className="line-clamp-2 font-display text-sm font-semibold text-ink hover:text-primary"
              >
                {purchase.name}
              </Link>
            ) : (
              <p className="line-clamp-2 font-display text-sm font-semibold text-ink">
                {purchase.name}
              </p>
            )}
            {purchase.sku ? (
              <p className="mt-1 font-display text-xs text-muted">
                SKU {purchase.sku}
              </p>
            ) : null}
            <p className="mt-2 font-display text-xs text-muted">
              Last ordered {formatOrderDate(purchase.datePurchased)}
              {purchase.orderNumber ? ` · #${purchase.orderNumber}` : ""}
            </p>
          </div>

          <div className="mt-4 flex items-center justify-between gap-3 border-t border-border pt-4">
            <div>
              <p className="font-display text-sm font-semibold text-ink">
                {formatPrice(purchase.total)}
              </p>
              <p className="font-display text-xs text-muted">
                Qty {purchase.quantity}
              </p>
            </div>
            {purchase.canReorder ? (
              <ReorderButton kind="purchase" id={purchase.id} label="Buy again" />
            ) : purchase.productSlug ? (
              <Link
                href={`/products/${purchase.productSlug}`}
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
