"use client";

import Link from "next/link";
import { useRef } from "react";
import { api } from "@ths/backend/api";
import { Pager, usePagedQuery } from "@/components/paging";
import { PageHeader, secondaryButton } from "@/components/ui";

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
  const receipts = usePagedQuery(api.inventory.receiptsPage, {}, { size: 25 });
  const top = useRef<HTMLElement>(null);
  const rows = receipts.rows;
  return (
    <section ref={top} className="space-y-3" aria-labelledby="history-title">
      <h2 id="history-title" className="font-display text-xl font-semibold">
        Delivery history
      </h2>
      {rows?.length === 0 ? (
        <p className="rounded-lg border border-dashed border-border px-6 py-10 text-center font-display text-sm text-ink-secondary">
          {receipts.number === 1
            ? "No deliveries recorded yet. Each delivery you confirm appears here with its own receipt."
            : "No more deliveries."}
        </p>
      ) : (
        <div
          aria-busy={receipts.status === "loading"}
          className={`overflow-x-auto transition-opacity duration-150 ${receipts.status === "loading" && rows ? "opacity-60" : ""}`}
        >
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
              {rows === undefined ? (
                <SkeletonRows />
              ) : (
                rows.map((receipt) => (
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
      <Pager list={receipts} noun={["delivery", "deliveries"]} top={top} />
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
