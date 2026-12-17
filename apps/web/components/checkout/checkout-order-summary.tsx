import { ShippingNote } from "@/components/checkout/shipping-note";
import Link from "next/link";

import { Badge } from "@/components/ui/badge";
import type { CheckoutView, PlannedLine } from "@/lib/checkout/plan";
import { removedCopy } from "@/lib/checkout/rx-reasons";
import { formatMoneyFromCents } from "@/lib/square/money";
import { cn } from "@/lib/utils";

type CheckoutOrderSummaryProps = {
  view: CheckoutView;
  updating?: boolean;
  usingTerms?: boolean;
};

function LineItem({ item, view }: { item: PlannedLine; view: CheckoutView }) {
  const removed = item.removed
    ? removedCopy(item.removed, view.shipToState, view.approvedStates)
    : null;
  return (
    <li className="flex flex-col gap-1 border-b border-border px-5 py-4 last:border-b-0 sm:flex-row sm:items-start sm:justify-between sm:gap-4">
      <div className="min-w-0">
        <p
          className={cn(
            "font-display text-sm font-semibold",
            removed ? "text-ink-secondary" : "text-ink",
          )}
        >
          {item.title}
        </p>
        <p className="mt-1 font-display text-xs text-muted">
          Qty {item.quantity}
          {item.sku ? ` · SKU ${item.sku}` : ""}
          {item.purchaseType === "subscribe" && item.frequencyLabel
            ? ` · Subscribe & Save · ${item.frequencyLabel}`
            : ""}
        </p>
        {removed ? null : (
          <p className="mt-1 text-xs text-muted">
            {formatMoneyFromCents(item.unitPriceCents)} per ordered unit ·{" "}
            {item.packaging ?? "Check pack size with customer care"}
          </p>
        )}
        <div className="mt-1.5 flex flex-wrap gap-1.5">
          {removed ? (
            <Badge variant="warning">{removed.label}</Badge>
          ) : item.prescription ? (
            <Badge variant="neutral">Prescription</Badge>
          ) : null}
          {!removed && item.priceKind === "company" ? (
            <span className="font-display text-xs text-accent">
              Company savings included
            </span>
          ) : null}
          {!removed && item.priceKind === "subscribe" ? (
            <span className="font-display text-xs text-accent">
              {item.discountPercent}% Subscribe &amp; Save discount applied
            </span>
          ) : null}
        </div>
      </div>
      <div className="text-left sm:text-right">
        <p
          className={cn(
            "font-display text-sm tabular-nums",
            removed ? "text-muted line-through" : "text-ink",
          )}
        >
          {formatMoneyFromCents(item.lineTotalCents)}
        </p>
        {!removed &&
        item.lineTotalCents < item.unitListPriceCents * item.quantity ? (
          <p className="mt-1 font-display text-xs text-muted line-through tabular-nums">
            {formatMoneyFromCents(item.unitListPriceCents * item.quantity)}
          </p>
        ) : null}
      </div>
    </li>
  );
}

export function CheckoutOrderSummary({
  view,
  updating = false,
  usingTerms = false,
}: CheckoutOrderSummaryProps) {
  const included = view.lines.filter((line) => line.removed === null);
  const removed = view.lines.filter((line) => line.removed !== null);
  const { payable } = view;
  return (
    <section
      aria-labelledby="checkout-order-heading"
      aria-busy={updating}
      className={cn(
        "overflow-hidden rounded-lg border border-border bg-bg transition-opacity",
        updating && "opacity-60",
      )}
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
        {included.map((item) => (
          <LineItem key={item.key} item={item} view={view} />
        ))}
      </ul>
      {removed.length > 0 ? (
        <div className="border-t border-border">
          <p className="bg-surface/60 px-5 pt-3 font-display text-xs font-semibold uppercase tracking-wide text-muted">
            Not in this order
          </p>
          <ul className="bg-surface/60">
            {removed.map((item) => (
              <LineItem key={item.key} item={item} view={view} />
            ))}
          </ul>
        </div>
      ) : null}
      <div className="space-y-2 border-t border-border bg-surface px-5 py-4">
        {payable.companySavingsCents > 0 ? (
          <div className="flex items-center justify-between gap-3">
            <p className="font-display text-sm text-ink-secondary">
              Company savings included
            </p>
            <p className="font-display text-sm font-medium text-accent">
              {formatMoneyFromCents(payable.companySavingsCents)}
            </p>
          </div>
        ) : null}
        {payable.subscribeSavingsCents > 0 ? (
          <div className="flex items-center justify-between gap-3">
            <p className="font-display text-sm text-ink-secondary">
              Subscribe &amp; Save savings included
            </p>
            <p className="font-display text-sm font-medium text-accent">
              {formatMoneyFromCents(payable.subscribeSavingsCents)}
            </p>
          </div>
        ) : null}
        <div className="flex items-center justify-between gap-3">
          <p className="font-display text-sm text-ink-secondary">Shipping</p>
          <p className="font-display text-sm text-ink">Quoted separately</p>
        </div>
        <div className="flex items-center justify-between gap-3 pt-1">
          <p className="font-display text-sm font-medium text-ink">
            {usingTerms && view.terms
              ? `Invoice total (Net ${view.terms.netDays})`
              : view.method === "invoice"
                ? "Invoice total"
                : "Total before shipping"}
          </p>
          <p className="font-display text-base font-semibold tabular-nums text-ink">
            {formatMoneyFromCents(payable.subtotalCents)}
          </p>
        </div>
        <ShippingNote />
        {usingTerms && view.terms ? (
          <p className="font-display text-xs text-ink-secondary">
            Nothing is charged today. Pay the invoice by bank
            transfer within {view.terms.netDays} days.
          </p>
        ) : view.method === "invoice" ? (
          <p className="font-display text-xs text-ink-secondary">
            Nothing is charged today. Pay the invoice by bank transfer, due on
            receipt.
          </p>
        ) : null}
        {removed.length > 0 ? (
          <p className="font-display text-xs text-ink-secondary">
            {view.method === null
              ? "Nothing in your cart can be ordered for this address yet."
              : removed.length === 1
                ? "Excludes 1 product you can't order yet. It stays in your cart."
                : `Excludes ${removed.length} products you can't order yet. They stay in your cart.`}
          </p>
        ) : null}
        {payable.hasSubscriptions ? (
          <p className="font-display text-xs text-ink-secondary">
            Subscribe &amp; Save on this order records the cadence you chose.
            {usingTerms || view.method === "invoice"
              ? " Placing it"
              : " Paying"}{" "}
            does not start an automatic reorder. Check your scheduling options under{" "}
            <Link
              href="/account/auto-reorders"
              className="text-primary hover:text-primary-hover"
            >
              automatic reorders
            </Link>
            .
          </p>
        ) : null}
      </div>
    </section>
  );
}
