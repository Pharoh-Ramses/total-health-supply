import Link from "next/link";

import type { CheckoutLineItem, CheckoutSummary } from "@/lib/cart/checkout";
import { formatMoneyFromCents } from "@/lib/square/money";

type CheckoutOrderSummaryProps = {
  summary: CheckoutSummary;
};

function LineItem({ item }: { item: CheckoutLineItem }) {
  return (
    <li className="flex flex-col gap-1 border-b border-border px-5 py-4 last:border-b-0 sm:flex-row sm:items-start sm:justify-between">
      <div className="min-w-0">
        <p className="font-display text-sm font-semibold text-ink">
          {item.title}
        </p>
        <p className="mt-1 font-display text-xs text-muted">
          Qty {item.quantity}
          {item.sku ? ` · SKU ${item.sku}` : ""}
          {item.purchaseType === "subscribe" && item.frequencyLabel
            ? ` · Subscribe & Save · ${item.frequencyLabel}`
            : ""}
        </p>
        <p className="mt-1 text-xs text-muted">
          {formatMoneyFromCents(item.unitPriceCents)} per ordered unit ·{" "}
          {item.packaging
            ? `Packaging: ${item.packaging}`
            : "Selling unit unconfirmed"}
        </p>
        {item.priceKind === "company" ? (
          <p className="mt-1 font-display text-xs text-accent">Company price</p>
        ) : null}
        {item.priceKind === "subscribe" ? (
          <p className="mt-1 font-display text-xs text-accent">
            {item.discountPercent}% Subscribe &amp; Save discount applied
          </p>
        ) : null}
      </div>
      <div className="text-left sm:text-right">
        <p className="font-display text-sm text-ink">
          {formatMoneyFromCents(item.lineTotalCents)}
        </p>
        <p className="mt-1 text-xs text-muted">
          {formatMoneyFromCents(item.unitPriceCents)} per ordered unit ·{" "}
          {item.packaging
            ? `Packaging: ${item.packaging}`
            : "Selling unit unconfirmed"}
        </p>
        {item.lineTotalCents < item.unitListPriceCents * item.quantity ? (
          <p className="mt-1 font-display text-xs text-muted line-through">
            {formatMoneyFromCents(item.unitListPriceCents * item.quantity)}
          </p>
        ) : null}
      </div>
    </li>
  );
}

export function CheckoutOrderSummary({ summary }: CheckoutOrderSummaryProps) {
  return (
    <section
      aria-labelledby="checkout-order-heading"
      className="overflow-hidden rounded-lg border border-border bg-bg"
    >
      <div className="border-b border-border bg-surface px-5 py-3">
        <h2
          id="checkout-order-heading"
          className="font-display text-sm font-semibold text-ink"
        >
          Order summary
        </h2>
      </div>
      <ul>
        {summary.items.map((item) => (
          <LineItem key={item.key} item={item} />
        ))}
      </ul>
      <div className="space-y-2 border-t border-border bg-surface px-5 py-4">
        {summary.companySavingsCents > 0 ? (
          <div className="flex items-center justify-between gap-3">
            <p className="font-display text-sm text-ink-secondary">Company price</p>
            <p className="font-display text-sm font-medium text-accent">
              −{formatMoneyFromCents(summary.companySavingsCents)}
            </p>
          </div>
        ) : null}
        {summary.subscribeSavingsCents > 0 ? (
          <div className="flex items-center justify-between gap-3">
            <p className="font-display text-sm text-ink-secondary">
              Subscribe &amp; Save
            </p>
            <p className="font-display text-sm font-medium text-accent">
              −{formatMoneyFromCents(summary.subscribeSavingsCents)}
            </p>
          </div>
        ) : null}
        <div className="flex items-center justify-between gap-3">
          <p className="font-display text-sm text-ink-secondary">Shipping</p>
          <p className="font-display text-sm text-ink">Arranged after order</p>
        </div>
        <div className="flex items-center justify-between gap-3 pt-1">
          <p className="font-display text-sm font-medium text-ink">Due today</p>
          <p className="font-display text-base font-semibold text-ink">
            {formatMoneyFromCents(summary.subtotalCents)}
          </p>
        </div>
        {summary.hasSubscriptions ? (
          <p className="font-display text-xs text-ink-secondary">
            Subscribe &amp; Save on this order records the cadence you chose.
            Paying does not start an automatic reorder. Set a schedule on{" "}
            <Link href="/account/auto-reorders" className="text-primary hover:text-primary-hover">
              automatic reorders
            </Link>.
          </p>
        ) : null}
      </div>
    </section>
  );
}
