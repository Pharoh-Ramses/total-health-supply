import Link from "next/link";
import type { api } from "@ths/backend/api";
import type { FunctionReturnType } from "convex/server";

import { formatDueDay } from "@/components/checkout/bank-transfer";
import { Badge } from "@/components/ui/badge";
import { ZoneLink } from "@/components/zone-link";
import { formatMoneyFromCents } from "@/lib/square/money";
import { formatPrice } from "@/lib/utils";

export type ShopperCreditTerms = NonNullable<
  FunctionReturnType<typeof api.account.creditTerms>
>;

function formatShortDate(at: number): string {
  return new Date(at).toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
}

/** Displays the practice's Net 30 credit limit, live balance, open invoices, and recently paid invoices. */
export function Net30CreditCard({ data }: { data: ShopperCreditTerms }) {
  const { terms, openInvoices, recentPaidInvoices } = data;

  if (!terms && openInvoices.length === 0 && recentPaidInvoices.length === 0) {
    return (
      <section className="mb-8 rounded-xl border border-border bg-bg p-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="max-w-xl">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="font-display text-base font-semibold text-ink">
                Net 30 payment terms
              </h2>
              <Badge variant="neutral">Not active</Badge>
            </div>
            <p className="mt-2 text-sm leading-6 text-ink-secondary">
              Orders usually require payment before shipping. If your practice
              has approved Net 30 credit, eligible orders within your available
              limit can ship before payment. Pay by bank transfer within 30 days.
            </p>
          </div>
          <ZoneLink
            href="/credit-application"
            className="inline-flex min-h-11 items-center justify-center rounded-lg border border-border bg-bg px-4 text-sm font-semibold text-ink transition-colors hover:bg-surface"
          >
            Apply for Net 30 credit
          </ZoneLink>
        </div>
      </section>
    );
  }

  const exactPercent =
    terms && terms.limitCents > 0
      ? (terms.usedCents / terms.limitCents) * 100
      : 0;
  const usedPercent = Math.min(100, Math.round(exactPercent));
  const barWidthPercent =
    terms && terms.usedCents > 0
      ? Math.max(2, Math.min(100, exactPercent))
      : 0;
  const usedPercentLabel =
    terms && terms.usedCents > 0 && exactPercent < 1
      ? "<1%"
      : `${usedPercent}%`;

  return (
    <section
      aria-labelledby="net30-credit-heading"
      className="mb-8 overflow-hidden rounded-xl border border-border bg-bg"
    >
      <div className="border-b border-border bg-surface/60 px-6 py-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <h2
              id="net30-credit-heading"
              className="font-display text-base font-semibold text-ink"
            >
              {terms ? `Net ${terms.netDays} credit` : "Net 30 credit"}
            </h2>
            {terms?.status === "active" && terms.pastDueCount === 0 ? (
              <Badge variant="success">Active</Badge>
            ) : terms?.status === "active" && terms.pastDueCount > 0 ? (
              <Badge variant="warning">
                Paused · {terms.pastDueCount}{" "}
                {terms.pastDueCount === 1 ? "past-due invoice" : "past-due invoices"}
              </Badge>
            ) : terms?.status === "paused" ? (
              <Badge variant="warning">Paused</Badge>
            ) : (
              <Badge variant="neutral">Inactive</Badge>
            )}
          </div>
          {terms ? (
            <p className="font-display text-xs text-muted">
              Payments by bank transfer restore your available credit as soon as
              our team confirms receipt.
            </p>
          ) : (
            <ZoneLink
              href="/credit-application"
              className="inline-flex min-h-10 items-center justify-center rounded-lg border border-border bg-bg px-3.5 text-xs font-semibold text-ink transition-colors hover:bg-surface"
            >
              Apply for Net 30 credit
            </ZoneLink>
          )}
        </div>

        {terms ? (
          <>
            <dl className="mt-5 grid gap-4 sm:grid-cols-3">
              <div className="rounded-lg border border-border bg-bg px-4 py-3">
                <dt className="font-display text-xs text-muted">
                  Credit limit
                </dt>
                <dd className="mt-1 font-display text-xl font-semibold tabular-nums text-ink">
                  {formatMoneyFromCents(terms.limitCents)}
                </dd>
              </div>
              <div className="rounded-lg border border-border bg-bg px-4 py-3">
                <dt className="font-display text-xs text-muted">
                  Unpaid balance
                </dt>
                <dd className="mt-1 font-display text-xl font-semibold tabular-nums text-ink">
                  {formatMoneyFromCents(terms.usedCents)}
                </dd>
              </div>
              <div className="rounded-lg border border-border bg-bg px-4 py-3">
                <dt className="font-display text-xs text-muted">
                  Available credit
                </dt>
                <dd className="mt-1 font-display text-xl font-semibold tabular-nums text-primary">
                  {formatMoneyFromCents(terms.availableCents)}
                </dd>
              </div>
            </dl>

            <div className="mt-4">
              <div className="flex items-center justify-between text-xs text-ink-secondary">
                <span>Credit used</span>
                <span className="font-medium tabular-nums">
                  {usedPercentLabel} of {formatMoneyFromCents(terms.limitCents)}
                </span>
              </div>
              <div
                role="progressbar"
                aria-label="Net 30 credit used"
                aria-valuenow={
                  terms.usedCents > 0 ? Math.max(1, usedPercent) : 0
                }
                aria-valuemin={0}
                aria-valuemax={100}
                className="mt-1.5 h-2.5 w-full overflow-hidden rounded-full bg-border"
              >
                <div
                  className={
                    terms.pastDueCount > 0 || usedPercent >= 85
                      ? "h-full rounded-full bg-warning-ink transition-all"
                      : "h-full rounded-full bg-primary transition-all"
                  }
                  style={{ width: `${barWidthPercent}%` }}
                />
              </div>
            </div>
          </>
        ) : null}
      </div>

      <div className="divide-y divide-border px-6">
        <div className="py-5">
          <h3 className="font-display text-xs font-semibold uppercase tracking-wide text-muted">
            Open Net 30 invoices ({openInvoices.length})
          </h3>
          {openInvoices.length === 0 ? (
            <p className="mt-2 text-sm text-ink-secondary">
              All Net 30 invoices are paid.
              {terms
                ? ` Your full ${formatMoneyFromCents(terms.limitCents)} limit is available.`
                : ""}
            </p>
          ) : (
            <ul className="mt-3 divide-y divide-border">
              {openInvoices.map((invoice) => (
                <li
                  key={invoice.orderId}
                  className="flex flex-col gap-3 py-3 first:pt-0 last:pb-0 sm:flex-row sm:items-center sm:justify-between"
                >
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <Link
                        href={`/account/orders/${invoice.orderId}`}
                        className="font-display text-sm font-semibold tabular-nums text-ink hover:text-primary"
                      >
                        {invoice.orderNumber}
                      </Link>
                      {invoice.invoiceNumber ? (
                        <span className="font-display text-xs text-muted">
                          {invoice.invoiceNumber}
                        </span>
                      ) : null}
                      {invoice.pastDue ? (
                        <Badge variant="warning">Past due</Badge>
                      ) : invoice.dueDay ? (
                        <Badge variant="neutral">
                          Due {formatDueDay(invoice.dueDay)}
                        </Badge>
                      ) : null}
                    </div>
                    <p className="mt-0.5 text-xs text-muted">
                      Placed {formatShortDate(invoice.createdAt)}
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-4">
                    <span className="font-display text-sm font-semibold tabular-nums text-ink">
                      {formatPrice(invoice.total)}
                    </span>
                    <div className="flex items-center gap-3 text-xs font-semibold">
                      <Link
                        href={`/account/orders/${invoice.orderId}/invoice`}
                        className="text-primary hover:underline"
                      >
                        Print invoice
                      </Link>
                      <Link
                        href={`/account/orders/${invoice.orderId}`}
                        className="text-ink-secondary hover:text-ink hover:underline"
                      >
                        View order
                      </Link>
                    </div>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>

        {recentPaidInvoices.length > 0 ? (
          <div className="py-5">
            <h3 className="font-display text-xs font-semibold uppercase tracking-wide text-muted">
              Recently paid ({recentPaidInvoices.length})
            </h3>
            <ul className="mt-3 divide-y divide-border">
              {recentPaidInvoices.map((invoice) => (
                <li
                  key={invoice.orderId}
                  className="flex flex-col gap-2 py-2.5 first:pt-0 last:pb-0 sm:flex-row sm:items-center sm:justify-between"
                >
                  <div className="flex flex-wrap items-center gap-2">
                    <Link
                      href={`/account/orders/${invoice.orderId}`}
                      className="font-display text-sm font-medium tabular-nums text-ink hover:text-primary"
                    >
                      {invoice.orderNumber}
                    </Link>
                    {invoice.invoiceNumber ? (
                      <span className="font-display text-xs text-muted">
                        {invoice.invoiceNumber}
                      </span>
                    ) : null}
                    <Badge variant="success">Paid</Badge>
                    {invoice.paidAt ? (
                      <span className="text-xs text-muted">
                        Confirmed {formatShortDate(invoice.paidAt)}
                      </span>
                    ) : null}
                  </div>
                  <div className="flex items-center gap-4">
                    <span className="font-display text-sm tabular-nums text-ink-secondary">
                      {formatPrice(invoice.total)}
                    </span>
                    <Link
                      href={`/account/orders/${invoice.orderId}/invoice`}
                      className="text-xs font-semibold text-primary hover:underline"
                    >
                      Invoice
                    </Link>
                  </div>
                </li>
              ))}
            </ul>
          </div>
        ) : null}
      </div>
    </section>
  );
}
