"use client";

import { usePaginatedQuery } from "convex/react";
import Link from "next/link";
import { api } from "@ths/backend/api";
import { LoadMore, PageHeader, secondaryButton } from "@/components/ui";

import { DeliveryBuilder } from "./delivery-builder";

function day(at: number): string {
  return new Date(at).toLocaleDateString("en-US", { dateStyle: "medium" });
}

function time(at: number): string {
  return new Date(at).toLocaleTimeString("en-US", { timeStyle: "short" });
}

export default function ReceivingPage() {
  return (
    <div className="space-y-10">
      <div className="space-y-6">
        <PageHeader
          title="Receiving"
          actions={
            <Link className={secondaryButton} href="/receiving/purchasing">
              Purchasing
            </Link>
          }
        >
          Record goods when they arrive. Stock and waiting orders update
          together when you confirm.
        </PageHeader>
        <DeliveryBuilder />
      </div>
      <DeliveryHistory />
    </div>
  );
}

function DeliveryHistory() {
  const receipts = usePaginatedQuery(
    api.inventory.receiptsPage,
    {},
    { initialNumItems: 25 },
  );
  const loading = receipts.status === "LoadingFirstPage";
  return (
    <section className="space-y-3" aria-labelledby="history-title">
      <h2 id="history-title" className="font-display text-xl font-semibold">
        Delivery history
      </h2>
      {!loading && receipts.results.length === 0 ? (
        <p className="rounded-lg border border-dashed border-border px-6 py-10 text-center font-display text-sm text-ink-secondary">
          No deliveries recorded yet. Each delivery you confirm appears here
          with its own receipt.
        </p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-left font-display text-sm">
            <caption className="sr-only">Delivery history</caption>
            <thead className="border-b border-border text-xs text-muted">
              <tr>
                <th scope="col" className="py-2.5 pr-4 font-medium">
                  Reference
                </th>
                <th
                  scope="col"
                  className="hidden py-2.5 pr-4 font-medium sm:table-cell"
                >
                  Supplier
                </th>
                <th
                  scope="col"
                  className="hidden py-2.5 pr-4 text-right font-medium sm:table-cell"
                >
                  Lines
                </th>
                <th scope="col" className="py-2.5 pr-4 text-right font-medium">
                  Units
                </th>
                <th scope="col" className="py-2.5 text-right font-medium">
                  Received
                </th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <SkeletonRows />
              ) : (
                receipts.results.map((receipt) => (
                  <tr
                    key={receipt._id}
                    className="relative border-b border-border hover:bg-surface"
                  >
                    <td className="py-2.5 pr-4">
                      <Link
                        href={`/receiving/${receipt._id}`}
                        className="font-medium text-ink after:absolute after:inset-0 hover:text-primary"
                      >
                        {receipt.reference}
                      </Link>
                      <p className="mt-0.5 text-xs text-muted sm:hidden">
                        {receipt.supplier ?? "No supplier"} ·{" "}
                        {receipt.lineCount}{" "}
                        {receipt.lineCount === 1 ? "line" : "lines"}
                      </p>
                    </td>
                    <td
                      className={`hidden pr-4 sm:table-cell ${receipt.supplier ? "text-ink-secondary" : "text-muted"}`}
                    >
                      {receipt.supplier ?? "Not given"}
                    </td>
                    <td className="hidden pr-4 text-right tabular-nums text-ink-secondary sm:table-cell">
                      {receipt.lineCount.toLocaleString()}
                    </td>
                    <td className="pr-4 text-right font-medium tabular-nums text-ink">
                      {receipt.units.toLocaleString()}
                    </td>
                    <td className="whitespace-nowrap text-right tabular-nums text-ink-secondary">
                      {day(receipt.postedAt)}
                      <span className="block text-xs text-muted">
                        {time(receipt.postedAt)}
                      </span>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      )}
      <LoadMore status={receipts.status} onMore={() => receipts.loadMore(25)} />
    </section>
  );
}

function SkeletonRows() {
  return Array.from({ length: 5 }, (_, index) => (
    <tr key={index} className="border-b border-border" aria-hidden="true">
      <td className="py-3 pr-4">
        <div className="h-3.5 w-32 animate-pulse rounded-sm bg-surface-raised" />
      </td>
      <td className="hidden pr-4 sm:table-cell">
        <div className="h-3.5 w-24 animate-pulse rounded-sm bg-surface" />
      </td>
      <td className="hidden pr-4 sm:table-cell">
        <div className="ml-auto h-3.5 w-6 animate-pulse rounded-sm bg-surface" />
      </td>
      <td className="pr-4">
        <div className="ml-auto h-3.5 w-8 animate-pulse rounded-sm bg-surface-raised" />
      </td>
      <td>
        <div className="ml-auto h-3.5 w-20 animate-pulse rounded-sm bg-surface" />
      </td>
    </tr>
  ));
}
